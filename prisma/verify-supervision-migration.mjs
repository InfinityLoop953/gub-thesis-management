import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import Database from "better-sqlite3";

const [recovery = "prisma/k4-working-before-supervision.db", rehearsal = "prisma/k4-rehearsal.db",
  populatedBaseline = "prisma/k4-populated-k3.db", populated = "prisma/k4-populated.db",
  fresh = "prisma/k4-fresh.db"] = process.argv.slice(2);
const versions = readdirSync("prisma/migrations", { withFileTypes: true })
  .filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
const newTables = ["ContinuingThesisWithdrawal", "SupervisorReassignmentCase", "WithdrawalClearance"];
const open = path => new Database(path, { readonly: true, fileMustExist: true });
const rows = (db, name) => db.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all();
const schema = db => db.prepare("SELECT type,name,sql FROM sqlite_schema ORDER BY name").all()
  .map(row => ({ ...row, sql: row.sql?.replace(/\r\n/g, "\n") ?? null }));
const sha = value => createHash("sha256").update(value).digest("hex");

function validate(db, count) {
  assert.equal(db.pragma("integrity_check", { simple: true }), "ok");
  assert.deepEqual(db.pragma("foreign_key_check"), []);
  const history = rows(db, "_prisma_migrations").sort((a, b) => a.migration_name.localeCompare(b.migration_name));
  assert.deepEqual(history.map(row => row.migration_name), versions.slice(0, count));
  for (const row of history) {
    const sql = readFileSync(`prisma/migrations/${row.migration_name}/migration.sql`, "utf8").replace(/\r\n/g, "\n");
    assert.ok(row.finished_at && !row.rolled_back_at);
    assert.ok([sql, sql.replace(/\n/g, "\r\n")].some(text => sha(text) === row.checksum), row.migration_name);
  }
}

function validateK4(db) {
  validate(db, 14);
  for (const table of newTables) {
    assert.deepEqual(rows(db, table), [], table);
    assert.ok(db.pragma(`foreign_key_list(${table})`).every(foreign => foreign.on_delete === "RESTRICT"), table);
  }
  const openCase = db.pragma("index_list(SupervisorReassignmentCase)").find(row => row.name === "SupervisorReassignmentCase_one_open");
  assert.equal(openCase?.unique, 1);
  assert.equal(openCase?.partial, 1);
  assert.equal(db.pragma("index_list(WithdrawalClearance)").find(row => row.name === "WithdrawalClearance_qualifyingParticipationId_key")?.unique, 1);
}

function compare(source, target, count) {
  const before = open(source), after = open(target);
  try {
    validate(before, count);
    validateK4(after);
    const existing = schema(before);
    const names = new Set(existing.map(row => row.name));
    const compareSql = row => names.has(row.name) && !(count === 11 && row.name === "ContinuingThesis");
    assert.deepEqual(schema(after).filter(compareSql), existing.filter(compareSql), "Previous schema objects");
    for (const { type, name } of existing) {
      if (type !== "table") continue;
      const current = rows(after, name);
      assert.deepEqual(name === "_prisma_migrations" ? current.filter(row => versions.indexOf(row.migration_name) < count) :
        current, rows(before, name), name);
    }
    if (count === 13) {
      assert.equal(rows(after, "ContinuingThesis").length, 5);
      assert.ok(rows(after, "ContinuingThesisParticipant").some(row => row.endReason === "TRANSFERRED"));
      assert.ok(rows(after, "ThesisTopicRevision").length);
      assert.ok(rows(after, "ContinuingMembershipChange").some(row => row.status === "EXECUTED"));
    }
    console.log(`PASS ${target}: 14 matching checksums; prior rows, relationships and custom indexes preserved.`);
  } finally { before.close(); after.close(); }
}

assert.equal(versions.length, 14);
assert.equal(versions.at(-1), "20261215160000_reassignment_and_withdrawal");
compare(recovery, rehearsal, 11);
compare(populatedBaseline, populated, 13);
const replay = open(fresh), reference = open(populated);
try {
  validateK4(replay);
  assert.deepEqual(schema(replay), schema(reference));
  console.log("PASS fresh replay matches populated schema and new tables start empty.");
} finally { replay.close(); reference.close(); }
