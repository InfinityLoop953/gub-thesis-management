import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import Database from "better-sqlite3";

const [original = "prisma/k2-working-before-participation.db", populated = "prisma/k2-populated-j.db",
  rehearsal = "prisma/k2-final-rehearsal.db", fresh = "prisma/k2-final-fresh.db",
  populatedRehearsal = "prisma/k2-final-populated.db"] = process.argv.slice(2);
const pending = "20261215140000_continuing_participation";
const directories = readdirSync("prisma/migrations", { withFileTypes: true })
  .filter(entry => entry.isDirectory() && entry.name <= pending).map(entry => entry.name).sort();
assert.equal(directories.length, 12);
assert.equal(directories.at(-1), pending);
const migration = name => readFileSync(`prisma/migrations/${name}/migration.sql`, "utf8").replace(/\r\n/g, "\n");
const open = path => new Database(path, { readonly: true, fileMustExist: true });
const schema = db => db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY name").all()
  .map(row => ({ ...row, sql: row.sql?.replace(/\r\n/g, "\n") ?? null }));
const rows = (db, table, cols = "*") => db.prepare(`SELECT ${cols} FROM "${table}" ORDER BY rowid`).all();
const hash = value => createHash("sha256").update(value).digest("hex");

function checkDatabase(db, count) {
  assert.equal(db.pragma("integrity_check", { simple: true }), "ok");
  assert.deepEqual(db.pragma("foreign_key_check"), []);
  const history = rows(db, "_prisma_migrations").sort((a, b) => a.migration_name.localeCompare(b.migration_name));
  assert.deepEqual(history.map(row => row.migration_name), directories.slice(0, count));
  for (const row of history) {
    const sql = migration(row.migration_name);
    assert.ok(row.finished_at && !row.rolled_back_at, row.migration_name);
    assert.ok([sql, sql.replace(/\n/g, "\r\n")].some(text => hash(text) === row.checksum), row.migration_name);
  }
}

function compare(source, target, populatedCase) {
  const old = open(source), migrated = open(target);
  try {
    checkDatabase(old, 11);
    checkDatabase(migrated, 12);
    const originalObjects = schema(old);
    const originalNames = new Set(originalObjects.map(row => row.name));
    assert.deepEqual(schema(migrated).filter(row => originalNames.has(row.name) && row.name !== "ContinuingThesis"),
      originalObjects.filter(row => row.name !== "ContinuingThesis"), "Prior schema objects and custom indexes");
    const originalTheses = rows(old, "ContinuingThesis");
    const afterTheses = rows(migrated, "ContinuingThesis");
    assert.deepEqual(afterTheses, originalTheses.map(row => ({
      ...row, initialSupervisorId: row.supervisorId, initialSupervisorName: row.supervisorName, endReason: null, managementRevision: 0,
    })));
    const beforeSnapshots = rows(old, "ThesisProposalParticipant");
    const counts = originalTheses.map(thesis => beforeSnapshots.filter(row => row.proposalId === thesis.proposalId).length).sort();
    assert.deepEqual(counts, populatedCase ? [1, 2, 3] : []);
    const expectedIntervals = originalTheses.flatMap(thesis => beforeSnapshots.filter(row => row.proposalId === thesis.proposalId)
      .map(row => ({ thesisId: thesis.id, studentId: row.studentId, membershipId: row.membershipId,
        startedAt: thesis.allocatedAt, endedAt: null, endReason: null })));
    const idOrder = (a, b) => a.membershipId.localeCompare(b.membershipId);
    const intervalColumns = "thesisId, studentId, membershipId, startedAt, endedAt, endReason";
    assert.deepEqual(rows(migrated, "ContinuingThesisParticipant", intervalColumns).sort(idOrder), expectedIntervals.sort(idOrder));
    assert.deepEqual(rows(migrated, "ThesisProposalParticipant"), beforeSnapshots.map(row => ({
      ...row, releasedAt: originalTheses.find(thesis => thesis.proposalId === row.proposalId)?.allocatedAt ?? row.releasedAt,
    })));
    for (const { name, type } of originalObjects) {
      if (type !== "table" || ["ContinuingThesis", "ThesisProposalParticipant"].includes(name)) continue;
      const actual = rows(migrated, name);
      assert.deepEqual(name === "_prisma_migrations" ? actual.filter(row => row.migration_name !== pending) : actual, rows(old, name), name);
    }
    console.log(`PASS ${target}: original data and indexes preserved, ${expectedIntervals.length} exact continuing intervals.`);
  } finally { old.close(); migrated.close(); }
}

compare(original, rehearsal, false);
compare(populated, populatedRehearsal, true);
const replay = open(fresh);
try {
  checkDatabase(replay, 12);
  assert.deepEqual(rows(replay, "ContinuingThesisParticipant"), []);
  assert.deepEqual(rows(replay, "ContinuingThesis"), []);
  console.log("PASS fresh replay with empty continuing tables.");
} finally { replay.close(); }

mkdirSync("out", { recursive: true });
const negatives = {
  "missing roster": [`DELETE FROM "ThesisProposalParticipant" WHERE "proposalId" = (SELECT "proposalId" FROM "ContinuingThesis" LIMIT 1)`, /consistent_original_roster/],
  "ambiguous active membership": [`
    DROP INDEX "GroupMember_one_active_group_per_student";
    INSERT INTO "GroupMember" ("id","groupId","studentId","role","status")
    SELECT 'extra-active-interval', (SELECT "id" FROM "ThesisGroup" WHERE "academicPeriodId" IS NULL LIMIT 1),
      p."studentId", 'MEMBER', 'ACTIVE' FROM "ThesisProposalParticipant" p JOIN "ContinuingThesis" t ON t."proposalId" = p."proposalId" LIMIT 1;
  `, /consistent_original_roster/],
  "duplicate claim": [`
    DROP INDEX "ThesisProposalParticipant_one_unreleased";
    INSERT INTO "ThesisProposalParticipant" ("proposalId","studentId","membershipId","role","name","studentCode","email")
    SELECT (SELECT "id" FROM "ThesisProposal" WHERE "status"='SUBMITTED' LIMIT 1), p."studentId", p."membershipId",
      p."role", p."name", p."studentCode", p."email"
    FROM "ThesisProposalParticipant" p JOIN "ContinuingThesis" t ON t."proposalId"=p."proposalId" LIMIT 1;
  `, /exclusive_original_participation/],
  "legacy conflict": [`
    UPDATE "Application" SET "submittedById" = (
      SELECT p."studentId" FROM "ThesisProposalParticipant" p JOIN "ContinuingThesis" t ON t."proposalId"=p."proposalId" LIMIT 1
    );
  `, /no_conflicting_legacy_participation/],
  "approved without allocation": [`DELETE FROM "ContinuingThesis" WHERE "id"=(SELECT "id" FROM "ContinuingThesis" LIMIT 1)`, /consistent_approved_allocation/],
  "missing academic decision": [`UPDATE "ThesisProposal" SET "decidedAt"=NULL WHERE "status"='APPROVED'`, /consistent_approved_allocation/],
  "unclassified ended record": [`UPDATE "ContinuingThesis" SET "endedAt"="allocatedAt" WHERE "id"=(SELECT "id" FROM "ContinuingThesis" LIMIT 1)`, /consistent_approved_allocation/],
  "late failure releasing claims": [`
    CREATE TRIGGER force_release_failure BEFORE UPDATE OF "releasedAt" ON "ThesisProposalParticipant"
    BEGIN SELECT RAISE(ABORT, 'forced claim release failure'); END;
  `, /forced claim release failure/],
};
const snapshot = db => ({ schema: schema(db), data: schema(db).filter(row => row.type === "table").map(row => rows(db, row.name)) });
for (const [label, [mutation, failure]] of Object.entries(negatives)) {
  const path = `out/k2-backfill-negative-${randomUUID()}.db`;
  const baseline = open(populated);
  try { await baseline.backup(path); } finally { baseline.close(); }
  const db = new Database(path, { fileMustExist: true });
  let before;
  try {
    db.pragma("foreign_keys = ON");
    db.exec(mutation);
    before = snapshot(db);
    assert.throws(() => db.exec(migration(pending)), failure);
  } finally { db.close(); }
  const after = open(path);
  try { assert.deepEqual(snapshot(after), before, label); } finally { after.close(); }
  console.log(`PASS ${label}: rejected with no durable changes.`);
}

const probePath = `out/k2-backfill-index-${randomUUID()}.db`;
const baseline = open(populatedRehearsal);
try { await baseline.backup(probePath); } finally { baseline.close(); }
const probe = new Database(probePath, { fileMustExist: true });
try {
  probe.pragma("foreign_keys = ON");
  const first = rows(probe, "ContinuingThesisParticipant")[0];
  const otherMembership = probe.prepare(`
    SELECT "id" FROM "GroupMember" WHERE "id" NOT IN (SELECT "membershipId" FROM "ContinuingThesisParticipant") LIMIT 1
  `).pluck().get();
  assert.ok(otherMembership);
  const insert = probe.prepare(`
    INSERT INTO "ContinuingThesisParticipant" ("id","thesisId","studentId","membershipId","startedAt","endedAt","endReason")
    VALUES (?,?,?,?,?,?,?)
  `);
  assert.throws(() => insert.run("second-active", first.thesisId, first.studentId, otherMembership, first.startedAt, null, null),
    { code: "SQLITE_CONSTRAINT_UNIQUE" });
  assert.throws(() => insert.run("invalid-ending", first.thesisId, first.studentId, otherMembership, first.startedAt, first.startedAt, null),
    { code: "SQLITE_CONSTRAINT_CHECK" });
  assert.equal(insert.run("index-probe-ended", first.thesisId, first.studentId, otherMembership, first.startedAt, first.startedAt, "TRANSFERRED").changes, 1);
  assert.equal(probe.pragma("index_list(ContinuingThesisParticipant)").find(row => row.name === "ContinuingThesisParticipant_one_active")?.partial, 1);
  console.log("PASS active uniqueness, ended interval compatibility and ending-reason constraint (isolated probe).");
} finally { probe.close(); }
