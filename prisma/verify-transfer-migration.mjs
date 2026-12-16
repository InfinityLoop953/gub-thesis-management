import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import Database from "better-sqlite3";

const [recovery = "prisma/k3-working-before-topics-transfers.db", workingCopy = "prisma/k3-rehearsal.db",
  populatedBaseline = "prisma/k2-final-populated.db", populatedCopy = "prisma/k3-populated.db",
  fresh = "prisma/k3-fresh.db"] = process.argv.slice(2);
const k2 = "20261215140000_continuing_participation";
const k3 = "20261215150000_topics_and_transfers";
const migrations = readdirSync("prisma/migrations", { withFileTypes: true })
  .filter(entry => entry.isDirectory() && entry.name <= k3).map(entry => entry.name).sort();
const tables = ["ThesisTopicRevision", "ContinuingMembershipChange", "ContinuingTransferDecision"].sort();
const sha = value => createHash("sha256").update(value).digest("hex");
const normalize = value => value?.replace(/\r\n/g, "\n") ?? null;
const open = path => new Database(path, { readonly: true, fileMustExist: true });
const schema = db => db.prepare("SELECT name,type,sql FROM sqlite_schema ORDER BY name").all().map(row => ({ ...row, sql: normalize(row.sql) }));
const rows = (db, name) => db.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all();

function verify(db, count) {
  assert.equal(db.pragma("integrity_check", { simple: true }), "ok");
  assert.deepEqual(db.pragma("foreign_key_check"), []);
  const history = rows(db, "_prisma_migrations").sort((a, b) => a.migration_name.localeCompare(b.migration_name));
  assert.deepEqual(history.map(row => row.migration_name), migrations.slice(0, count));
  for (const row of history) {
    const sql = normalize(readFileSync(`prisma/migrations/${row.migration_name}/migration.sql`, "utf8"));
    assert.ok(row.finished_at && !row.rolled_back_at && [sql, sql.replace(/\n/g, "\r\n")].some(text => sha(text) === row.checksum), row.migration_name);
  }
}

function preserved(before, after, version) {
  const original = open(before), upgraded = open(after);
  try {
    verify(original, version);
    verify(upgraded, 13);
    const prior = schema(original);
    const names = new Set(prior.map(row => row.name));
    const exempt = row => version === 11 && row.name === "ContinuingThesis";
    assert.deepEqual(schema(upgraded).filter(row => names.has(row.name) && !exempt(row)), prior.filter(row => !exempt(row)));
    for (const row of prior) {
      if (row.type !== "table") continue;
      let actual = rows(upgraded, row.name);
      if (row.name === "_prisma_migrations") actual = actual.filter(entry => entry.migration_name !== k3 &&
        (version === 12 || entry.migration_name !== k2));
      assert.deepEqual(actual, rows(original, row.name), row.name);
    }
    const newTables = schema(upgraded).filter(row => row.type === "table" && !names.has(row.name)).map(row => row.name);
    assert.deepEqual(newTables, version === 12 ? tables : [...tables, "ContinuingThesisParticipant"].sort());
    for (const table of tables) assert.deepEqual(rows(upgraded, table), [], table);
    assert.equal(rows(upgraded, "ContinuingThesisParticipant").length, version === 12 ? 6 : 0);
    assert.equal(upgraded.pragma("index_list(ContinuingMembershipChange)").find(row =>
      row.name === "ContinuingMembershipChange_one_open")?.partial, 1);
    console.log(`PASS ${after}: 13 matching migrations, all prior rows and indexes preserved, K3 tables empty.`);
  } finally { original.close(); upgraded.close(); }
}

assert.equal(migrations.length, 13);
assert.equal(migrations.at(-1), k3);
preserved(recovery, workingCopy, 11);
preserved(populatedBaseline, populatedCopy, 12);
const db = open(fresh), expected = open(populatedCopy);
try {
  verify(db, 13);
  assert.deepEqual(schema(db), schema(expected));
  for (const table of tables) assert.deepEqual(rows(db, table), []);
  console.log("PASS fresh replay and populated rehearsal have identical schema objects.");
} finally { db.close(); expected.close(); }
