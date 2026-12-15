import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import Database from "better-sqlite3";
import { build } from "esbuild";

const id = () => randomBytes(12).toString("hex");
const script = fileURLToPath(import.meta.url);
const cellCommand = (intent, facultyId, confirmed = false) => ({ intent, facultyId, confirmed });

async function worker(bundle, payload) {
  const api = await import(pathToFileURL(bundle).href);
  try {
    const request = JSON.parse(payload);
    const go = once(process, "message");
    process.send("ready");
    await go;
    await api.updateResearchCell(request.target, request.command);
    process.send({ ok: true });
  } catch (error) {
    process.send({ ok: false, reason: error.code ?? error.message });
  } finally {
    await api.prisma.$disconnect();
    process.disconnect();
  }
}

async function race(bundle, requests) {
  const children = requests.map(request => fork(script, ["--worker", bundle, JSON.stringify(request)], {
    stdio: ["ignore", "inherit", "inherit", "ipc"],
  }));
  try {
    const listen = child => Promise.race([
      once(child, "message").then(([value]) => value),
      once(child, "exit").then(([code]) => { throw new Error(`Appointment worker exited (${code})`); }),
    ]);
    assert.deepEqual(await Promise.all(children.map(listen)), ["ready", "ready"]);
    const results = Promise.all(children.map(listen));
    children.forEach(child => child.send("go"));
    return await results;
  } finally {
    children.forEach(child => { if (child.connected) child.disconnect(); });
  }
}

async function verify(baseline) {
  const tag = randomUUID();
  const target = `prisma/h2-test-${tag}.db`;
  const bundle = resolve(`out/h2-test-${tag}.mjs`);
  assert.ok(!existsSync(target));
  mkdirSync("out", { recursive: true });
  const source = new Database(baseline, { readonly: true, fileMustExist: true });
  try {
    assert.equal(source.prepare("SELECT count(*) FROM _prisma_migrations WHERE migration_name='20261214120000_research_cells' AND finished_at IS NOT NULL AND rolled_back_at IS NULL").pluck().get(), 1);
    assert.equal(source.prepare("SELECT count(*) FROM Faculty").pluck().get(), 2);
    assert.equal(source.prepare("SELECT count(*) FROM ResearchCell").pluck().get(), 0);
    await source.backup(target);
  } finally {
    source.close();
  }
  process.env.DATABASE_URL = `file:./${target}`;
  await build({
    stdin: { contents: `
      export { prisma } from './src/lib/prisma';
      export { requireCellHead } from './src/lib/research-cells/authorization';
      export { updateResearchCell, updateFaculty, saveFacultyInterests } from './src/lib/research-cells/operations';
      export { cellFields, institutionalFields } from './src/lib/research-cells/validation';
      export { getRemainingCapacity, getAvailability } from './src/lib/supervisors/requirements';
      export { facultyRulesSelect, toFacultyRules } from './src/lib/applications/applicant';
    `, resolveDir: process.cwd() },
    outfile: bundle, bundle: true, platform: "node", format: "esm", packages: "external",
    plugins: [{
      name: "test-request-context",
      setup(builder) {
        builder.onResolve({ filter: /^(server-only|next\/(headers|server|navigation))$/ }, args =>
          ({ path: args.path, namespace: "test-request-context" }));
        builder.onLoad({ filter: /.*/, namespace: "test-request-context" }, args => ({
          contents: {
            "server-only": "",
            "next/headers": "export async function cookies(){return {get(){return globalThis.testSessionToken ? {value:globalThis.testSessionToken} : undefined}}}",
            "next/server": "export async function connection(){}",
            "next/navigation": "export function redirect(path){throw Error('redirect '+path)}",
          }[args.path],
        }));
      },
    }],
  });
  const api = await import(pathToFileURL(bundle).href);
  const { prisma, updateResearchCell, updateFaculty, requireCellHead } = api;
  const db = new Database(target, { fileMustExist: true });
  db.pragma("foreign_keys = ON");
  db.pragma("journal_mode = WAL");
  let passed = 0;
  const pass = name => { passed++; console.log(`PASS ${name}`); };
  const cellTarget = async id => ({ id, revision: (await prisma.researchCell.findUniqueOrThrow({ where: { id } })).updatedAt.toISOString() });
  const facultyTarget = async id => ({ id, revision: (await prisma.faculty.findUniqueOrThrow({ where: { id } })).updatedAt.toISOString() });
  const head = researchCellId => prisma.researchCellFaculty.findFirst({ where: { researchCellId, isHead: true } });
  const form = values => { const data = new FormData(); Object.entries(values).forEach(([key, value]) => data.set(key, value)); return data; };
  async function authenticate(userId) {
    const token = randomBytes(32).toString("base64url");
    await prisma.session.create({ data: { userId, expiresAt: new Date(Date.now() + 3600000), tokenHash: createHash("sha256").update(token).digest("hex") } });
    globalThis.testSessionToken = token;
    return token;
  }
  try {
    const [faculty, other] = await prisma.faculty.findMany({ orderBy: { employeeCode: "asc" } });
    const student = await prisma.student.findFirstOrThrow();
    const first = await prisma.researchCell.create({ data: api.cellFields(form({ code: " fixture-a ", name: "First cell", description: "" })) });
    const second = await prisma.researchCell.create({ data: api.cellFields(form({ code: "FIXTURE-B", name: "Second cell", description: "" })) });
    assert.equal(first.code, "FIXTURE-A");
    await assert.rejects(() => prisma.researchCell.create({ data: api.cellFields(form({ code: "fixture-a", name: "Duplicate", description: "" })) }), { code: "P2002" });
    assert.throws(() => db.prepare("UPDATE ResearchCell SET code='invalid' WHERE id=?").run(first.id));
    assert.throws(() => db.prepare("UPDATE Faculty SET revisedTeamLimit=-1 WHERE id=?").run(faculty.id));
    assert.throws(() => db.prepare("UPDATE Faculty SET revisedTeamLimit=1.5 WHERE id=?").run(faculty.id));
    for (const value of [null, 0, 3]) await prisma.faculty.update({ where: { id: faculty.id }, data: { revisedTeamLimit: value } });
    assert.throws(() => api.institutionalFields(form({
      selectionMethod: "MINIMUM_CGPA", minCgpa: "3.25", revisedTeamLimit: "-1", maxSupervisionCapacity: "4",
      name: "Fixture", employeeCode: "FIXTURE", designation: "Lecturer", department: "Computing",
    })), /Revised team limit/);
    pass("normalized code uniqueness and database/server limit validation");

    const empty = await cellTarget(first.id);
    await assert.rejects(() => updateResearchCell(empty, cellCommand("add", id())), /not found/);
    assert.deepEqual(await cellTarget(first.id), empty);
    await updateResearchCell(empty, cellCommand("add", faculty.id));
    await assert.rejects(() => updateResearchCell(empty, cellCommand("add", other.id)), /changed/);
    await updateResearchCell(await cellTarget(first.id), cellCommand("add", other.id));
    await updateResearchCell(await cellTarget(second.id), cellCommand("add", faculty.id));
    await assert.rejects(async () => updateResearchCell(await cellTarget(first.id), cellCommand("add", faculty.id)), { code: "P2002" });
    assert.throws(() => db.prepare("INSERT INTO ResearchCellFaculty(researchCellId,facultyId) VALUES(?,?)").run(second.id, id()));
    pass("affiliation integrity, tampered identifiers, stale state and rollback");

    const initial = await cellTarget(first.id);
    const appointments = await race(bundle, [faculty, other].map(person => ({ target: initial, command: cellCommand("appoint", person.id) })));
    assert.equal(appointments.filter(item => item.ok).length, 1);
    const winner = (await head(first.id)).facultyId === faculty.id ? faculty : other;
    const loser = winner.id === faculty.id ? other : faculty;
    assert.throws(() => db.prepare("UPDATE ResearchCellFaculty SET isHead=1 WHERE researchCellId=? AND facultyId=?").run(first.id, loser.id));
    const originalToken = await authenticate(winner.userId);
    assert.equal(await requireCellHead(first.id), winner.id);
    await assert.rejects(() => requireCellHead(second.id), /Current Head/);
    await authenticate(student.userId);
    await assert.rejects(() => requireCellHead(first.id), /redirect \/student\/dashboard/);
    globalThis.testSessionToken = undefined;
    await assert.rejects(() => requireCellHead(first.id), /redirect \/login/);
    pass("independent-process appointment race and actual session/DAL cell-scoping guard");

    await updateResearchCell(await cellTarget(second.id), cellCommand("appoint", faculty.id));
    const replacement = await cellTarget(first.id);
    await assert.rejects(() => updateResearchCell(replacement, cellCommand("appoint", loser.id)), /Confirm replacement/);
    await assert.rejects(() => updateResearchCell(replacement, cellCommand("remove", winner.id)), /Confirm removal/);
    assert.deepEqual(await cellTarget(first.id), replacement);
    await updateResearchCell(replacement, cellCommand("appoint", loser.id, true));
    await assert.rejects(() => updateResearchCell(replacement, cellCommand("appoint", winner.id, true)), /changed/);
    globalThis.testSessionToken = originalToken;
    await assert.rejects(() => requireCellHead(first.id), /Current Head/);
    assert.equal((await head(first.id)).facultyId, loser.id);
    assert.equal((await head(second.id)).facultyId, faculty.id);
    pass("confirmation, replacement conflict and Head revocation with the original session");

    // The same faculty member can lead both cells.
    if (loser.id !== faculty.id) await updateResearchCell(await cellTarget(first.id), cellCommand("appoint", faculty.id, true));
    const facultyToken = await authenticate(faculty.userId);
    assert.equal(await requireCellHead(first.id), faculty.id);
    assert.equal(await requireCellHead(second.id), faculty.id);
    const firstTarget = await cellTarget(first.id);
    await assert.rejects(() => updateResearchCell(firstTarget, { intent: "deactivate", confirmed: false }), /Confirm deactivation/);
    await updateResearchCell(firstTarget, { intent: "deactivate", confirmed: true });
    await assert.rejects(() => requireCellHead(first.id), /Current Head/);
    await updateResearchCell(await cellTarget(first.id), { intent: "activate" });
    assert.equal(await head(first.id), null);
    await updateResearchCell(await cellTarget(first.id), cellCommand("appoint", faculty.id));
    await updateResearchCell(await cellTarget(first.id), cellCommand("remove", faculty.id, true));
    assert.equal(await head(first.id), null);
    await assert.rejects(() => requireCellHead(first.id), /Current Head/);
    await updateResearchCell(await cellTarget(first.id), cellCommand("add", faculty.id));
    await updateResearchCell(await cellTarget(first.id), cellCommand("appoint", faculty.id));
    const staleCell = await cellTarget(first.id);
    const before = await facultyTarget(faculty.id);
    await assert.rejects(() => updateFaculty(before, { intent: "deactivate", confirmed: false }), /Confirm deactivation/);
    await updateFaculty(before, { intent: "deactivate", confirmed: true });
    assert.equal(await prisma.session.count({ where: { userId: faculty.userId } }), 0);
    assert.equal(await head(first.id), null);
    assert.equal(await head(second.id), null);
    await assert.rejects(() => requireCellHead(second.id), /redirect \/login/);
    await assert.rejects(() => updateResearchCell(staleCell, cellCommand("appoint", other.id)), /changed/);
    await updateFaculty(await facultyTarget(faculty.id), { intent: "activate" });
    globalThis.testSessionToken = facultyToken;
    await assert.rejects(() => requireCellHead(second.id), /redirect \/login/);
    assert.equal(await prisma.researchCellFaculty.count({ where: { facultyId: faculty.id } }), 2);
    pass("cell and faculty activation, multi-cell leadership, session deletion and no Head restoration");

    await api.saveFacultyInterests(faculty.userId, ["New interest"]);
    await assert.rejects(() => api.saveFacultyInterests(student.userId, ["Tampered"]), /active faculty profile/);
    assert.deepEqual((await prisma.faculty.findUniqueOrThrow({ where: { id: faculty.id } })).researchInterests, ["New interest"]);
    const legacy = await prisma.thesisGroup.findFirstOrThrow();
    const application = await prisma.application.create({ data: {
      groupId: legacy.id, facultyId: faculty.id, status: "PENDING", researchInterests: "Fixture", groupSkills: "Fixture", motivation: "Fixture",
    } });
    await prisma.thesisGroup.update({ where: { id: legacy.id }, data: { allocationStatus: "ALLOCATED", allocatedFacultyId: faculty.id } });
    for (const [status, count] of [["PENDING", 0], ["UNDER_REVIEW", 0], ["ACCEPTED", 1], ["REJECTED", 0]]) {
      await prisma.application.update({ where: { id: application.id }, data: { status } });
      const rules = api.toFacultyRules(await prisma.faculty.findUniqueOrThrow({ where: { id: faculty.id }, select: api.facultyRulesSelect }));
      assert.equal(rules.acceptedCount, count);
      assert.equal(api.getRemainingCapacity(rules.capacity, rules.acceptedCount), faculty.maxSupervisionCapacity - count);
    }
    await prisma.application.update({ where: { id: application.id }, data: { status: "ACCEPTED" } });
    await prisma.thesisGroup.update({ where: { id: legacy.id }, data: { status: "DISBANDED" } });
    const rules = api.toFacultyRules(await prisma.faculty.findUniqueOrThrow({ where: { id: faculty.id }, select: api.facultyRulesSelect }));
    assert.equal(rules.acceptedCount, 0);
    await updateFaculty(await facultyTarget(faculty.id), { intent: "deactivate", confirmed: true });
    assert.equal((await prisma.application.findUniqueOrThrow({ where: { id: application.id } })).facultyId, faculty.id);
    assert.equal((await prisma.thesisGroup.findUniqueOrThrow({ where: { id: legacy.id } })).allocatedFacultyId, faculty.id);
    assert.equal(db.pragma("integrity_check", { simple: true }), "ok");
    assert.deepEqual(db.pragma("foreign_key_check"), []);
    pass("faculty ownership, exact legacy capacity, historical relationships and SQLite integrity");
    console.log(`${passed} research cell scenario groups passed.`);
  } finally {
    db.close();
    await prisma.$disconnect();
  }
}

if (process.argv[2] === "--worker") {
  await worker(process.argv[3], process.argv[4]);
} else {
  await verify(process.argv[2] ?? "prisma/h2-fresh.db");
}
