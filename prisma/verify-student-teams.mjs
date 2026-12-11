import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync, mkdirSync } from "node:fs";
import { basename, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import Database from "better-sqlite3";
import { build } from "esbuild";

const script = fileURLToPath(import.meta.url);
const open = new Date("2031-01-01T00:00:00Z");
const close = new Date("2031-01-02T00:00:00Z");
const deadline = new Date("2031-01-03T00:00:00Z");

function ok(result) {
  assert.equal(result.ok, true, JSON.stringify(result));
  return result.value;
}

function denied(result, code) {
  assert.equal(result.ok, false);
  if (code) assert.equal(result.code, code);
}

async function worker(bundle, userId, invitationId) {
  const api = await import(pathToFileURL(bundle).href);
  try {
    const operations = api.createTeamOperations(api.prisma, () => open);
    const go = once(process, "message");
    process.send("ready");
    await go;
    const result = await operations.acceptInvitation(userId, invitationId);
    process.send(result);
  } finally {
    await api.prisma.$disconnect();
    process.disconnect();
  }
}

async function contend(bundle, requests) {
  const children = requests.map(args => fork(script, ["--worker", bundle, ...args], {
    stdio: ["ignore", "inherit", "inherit", "ipc"],
  }));
  function message(child) {
    return new Promise((resolve, reject) => {
      const onExit = code => reject(new Error(`Contention worker exited before responding (${code})`));
      child.once("exit", onExit);
      child.once("message", value => {
        child.off("exit", onExit);
        resolve(value);
      });
    });
  }
  try {
    assert.deepEqual(await Promise.all(children.map(message)), ["ready", "ready"]);
    const result = Promise.all(children.map(message));
    for (const child of children) child.send("go");
    return await result;
  } finally {
    for (const child of children) if (child.connected) child.disconnect();
  }
}

async function verify(baseline) {
  const sourcePath = resolve(baseline ?? "prisma/g2-rehearsal.db");
  const key = randomUUID();
  const target = resolve(`prisma/g2-test-${key}.db`);
  const bundle = resolve(`out/g2-test-${key}.mjs`);
  assert.ok(!existsSync(target));
  mkdirSync("out", { recursive: true });
  const source = new Database(sourcePath, { readonly: true, fileMustExist: true });
  try {
    assert.equal(source.prepare("SELECT count(*) FROM _prisma_migrations WHERE migration_name=? AND finished_at IS NOT NULL AND rolled_back_at IS NULL").pluck().get("20261211120000_student_teams"), 1);
    await source.backup(target);
  } finally {
    source.close();
  }
  process.env.DATABASE_URL = `file:./prisma/${basename(target)}`;
  const sqlite = new Database(target, { fileMustExist: true });
  sqlite.pragma("journal_mode=WAL");
  await build({
    stdin: {
      contents: `export { createTeamOperations } from './src/lib/student-teams/operations';
        export { prisma } from './src/lib/prisma';
        export { loadApplicant, facultyRulesSelect, toFacultyRules } from './src/lib/applications/applicant';
        export { evaluateGroupReadiness, evaluateForFaculty } from './src/lib/supervisors/requirements';
        export { submitSupervisorApplication } from './src/lib/applications/submit';`,
      resolveDir: process.cwd(),
    },
    outfile: bundle,
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    plugins: [{
      name: "test-server-context", setup(plugin) {
        plugin.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "empty" }));
        plugin.onLoad({ filter: /.*/, namespace: "empty" }, () => ({ contents: "" }));
      },
    }],
  });
  const api = await import(pathToFileURL(bundle).href);
  const { prisma } = api;
  let now = open;
  const team = api.createTeamOperations(prisma, () => now);
  try {
    assert.equal(await prisma.academicPeriod.count(), 0);
    const period = await prisma.academicPeriod.create({ data: {
      academicYear: 2031, semester: "SPRING", status: "CURRENT",
      teamFormationOpensAt: open, teamFormationClosesAt: close, teamReorganizationDeadlineAt: deadline,
      proposalSubmissionOpensAt: close, proposalSubmissionClosesAt: deadline,
    } });
    const people = [];
    for (let i = 0; i < 16; i++) {
      const profile = await prisma.student.create({ data: {
        studentCode: `G2-${i}`, department: "Computer Science", completedCredits: 120, cgpa: 3.75,
        user: { create: { email: `g2-${i}@example.test`, name: `Test Student ${i}`, passwordHash: "fixture", role: "STUDENT", studentApprovedAt: open } },
      } });
      people.push(profile);
    }
    const uid = i => people[i].userId;
    const invite = async (leader, group, recipient) => ok(await team.sendInvitation(uid(leader), group.id, people[recipient].studentCode));
    const active = group => prisma.groupMember.findMany({ where: { groupId: group.id, status: "ACTIVE" } });
    const status = async id => (await prisma.teamInvitation.findUniqueOrThrow({ where: { id } })).status;

    now = new Date(+open - 1);
    denied(await team.createTeam(uid(0), period.id), "WINDOW_CLOSED");
    now = open;
    const a = ok(await team.createTeam(uid(0), period.id));
    const b = ok(await team.createTeam(uid(1), period.id));
    assert.equal((await active(a)).length, 1);
    assert.equal(ok(await team.getCurrentTeam(uid(0))).role, "LEADER");
    denied(await team.createTeam(uid(0), period.id), "ALREADY_MEMBER");
    denied(await team.createTeam("missing-account", period.id), "FORBIDDEN");
    await prisma.user.update({ where: { id: uid(15) }, data: { isActive: false } });
    denied(await team.getInvitations(uid(15)), "FORBIDDEN");
    await prisma.user.update({ where: { id: uid(15) }, data: { isActive: true, studentApprovedAt: null } });
    denied(await team.createTeam(uid(15), period.id), "FORBIDDEN");
    denied(await team.sendInvitation(uid(1), a.id, people[2].studentCode), "UNAVAILABLE");
    denied(await team.sendInvitation(uid(0), a.id, people[0].studentCode), "UNAVAILABLE");
    assert.deepEqual(ok(await team.findTeammate(uid(0), a.id, "g2-2")), { name: "Test Student 2", canInvite: true });
    const declined = await invite(0, a, 2);
    denied(await team.sendInvitation(uid(0), a.id, people[2].studentCode), "DUPLICATE");
    denied(await team.acceptInvitation(uid(3), declined.id), "UNAVAILABLE");
    assert.equal(ok(await team.getInvitations(uid(2))).incoming[0].id, declined.id);
    ok(await team.declineInvitation(uid(2), declined.id));
    assert.equal(await status(declined.id), "DECLINED");
    const cancelled = await invite(0, a, 2);
    denied(await team.cancelInvitation(uid(1), cancelled.id), "STALE");
    ok(await team.cancelInvitation(uid(0), cancelled.id));
    assert.equal(await status(cancelled.id), "CANCELLED");
    console.log("PASS opening boundary, solo creation, membership uniqueness, access, lookup privacy and invitation states");

    const formerInvite = await invite(0, a, 2);
    await prisma.student.update({ where: { id: people[2].id }, data: { completedCredits: 0 } });
    denied(await team.acceptInvitation(uid(2), formerInvite.id), "INELIGIBLE");
    assert.equal(await status(formerInvite.id), "PENDING");
    await prisma.student.update({ where: { id: people[2].id }, data: { completedCredits: 120 } });
    sqlite.exec("CREATE TRIGGER force_failed_join BEFORE INSERT ON GroupMember BEGIN SELECT RAISE(ABORT, 'forced test failure'); END");
    await assert.rejects(() => team.acceptInvitation(uid(2), formerInvite.id));
    sqlite.exec("DROP TRIGGER force_failed_join");
    assert.equal(await status(formerInvite.id), "PENDING");
    assert.equal((await active(a)).length, 1);
    const interval = ok(await team.acceptInvitation(uid(2), formerInvite.id));
    denied(await team.leaveTeam(uid(0), a.id, ok(await team.getCurrentTeam(uid(0))).id), "TRANSFER_REQUIRED");
    console.log("PASS eligibility recheck, transactional rollback and exactly one leader");

    const seat3 = await invite(0, a, 3);
    const seat4 = await invite(0, a, 4);
    const seats = await contend(bundle, [[uid(3), seat3.id], [uid(4), seat4.id]]);
    assert.equal(seats.filter(result => result.ok).length, 1);
    assert.equal((await active(a)).length, 3);
    assert.equal((await active(a)).filter(m => m.role === "LEADER").length, 1);
    assert.deepEqual((await Promise.all([status(seat3.id), status(seat4.id)])).sort(), ["ACCEPTED", "CANCELLED"]);
    const competingTeam = ok(await team.createTeam(uid(5), period.id));
    const first = await invite(1, b, 6);
    const second = await invite(5, competingTeam, 6);
    const choices = await contend(bundle, [[uid(6), first.id], [uid(6), second.id]]);
    assert.equal(choices.filter(result => result.ok).length, 1);
    assert.equal(await prisma.groupMember.count({ where: { studentId: people[6].id, status: "ACTIVE" } }), 1);
    assert.deepEqual((await Promise.all([status(first.id), status(second.id)])).sort(), ["ACCEPTED", "CANCELLED"]);
    denied(await team.sendInvitation(uid(0), a.id, people[7].studentCode), "FULL");
    console.log("PASS independent SQLite processes compete for the last seat and the same student");

    const firstTime = await invite(1, b, 7);
    const solo = ok(await team.createTeam(uid(8), period.id));
    const closedOnDissolve = await invite(8, solo, 9);
    now = close;
    denied(await team.createTeam(uid(10), period.id), "WINDOW_CLOSED");
    denied(await team.acceptInvitation(uid(7), firstTime.id), "WINDOW_CLOSED");
    denied(await team.sendInvitation(uid(1), b.id, people[10].studentCode), "UNAVAILABLE");
    assert.deepEqual(await team.findTeammate(uid(1), b.id, people[10].studentCode),
      await team.findTeammate(uid(1), b.id, "UNKNOWN-CODE"));
    ok(await team.dissolveSoloTeam(uid(8), solo.id));
    assert.equal(await status(closedOnDissolve.id), "CANCELLED");
    assert.equal((await prisma.thesisGroup.findUniqueOrThrow({ where: { id: solo.id } })).status, "DISBANDED");
    await prisma.student.update({ where: { id: people[2].id }, data: { completedCredits: 0 } });
    ok(await team.leaveTeam(uid(2), a.id, interval.id));
    await prisma.student.update({ where: { id: people[2].id }, data: { completedCredits: 120 } });
    const rejoin = await invite(0, a, 2);
    const rejoined = ok(await team.acceptInvitation(uid(2), rejoin.id));
    assert.notEqual(rejoined.id, interval.id);
    denied(await team.leaveTeam(uid(2), a.id, interval.id), "STALE");
    const ownHistory = ok(await team.getMemberships(uid(2)));
    assert.equal(ownHistory.length, 2);
    assert.ok(ownHistory.find(m => m.id === interval.id && m.status === "LEFT" && m.leftAt));
    ok(await team.transferLeadership(uid(0), a.id, rejoined.id));
    assert.equal((await active(a)).find(m => m.role === "LEADER").studentId, people[2].id);
    now = deadline;
    denied(await team.leaveTeam(uid(0), a.id, ok(await team.getCurrentTeam(uid(0))).id), "WINDOW_CLOSED");
    ok(await team.declineInvitation(uid(7), firstTime.id));
    console.log("PASS exact formation close and reorganization cutoff, historical rejoin, transfer, dissolution and decline after closure");

    now = open;
    const reopeningInvite = await invite(1, b, 7);
    now = close;
    denied(await team.acceptInvitation(uid(7), reopeningInvite.id), "WINDOW_CLOSED");
    await prisma.academicPeriod.update({ where: { id: period.id }, data: { teamFormationClosesAt: deadline } });
    ok(await team.acceptInvitation(uid(7), reopeningInvite.id));
    await prisma.academicPeriod.update({ where: { id: period.id }, data: { teamFormationClosesAt: close } });
    now = open;
    const transferPending = ok(await team.createTeam(uid(11), period.id));
    const trainee = await invite(11, transferPending, 12);
    const targetMember = ok(await team.acceptInvitation(uid(12), trainee.id));
    const pendingAfterTransfer = await invite(11, transferPending, 13);
    ok(await team.transferLeadership(uid(11), transferPending.id, targetMember.id));
    assert.equal(await status(pendingAfterTransfer.id), "CANCELLED");
    const beforeCreate = await invite(12, transferPending, 14);
    const ownTeam = ok(await team.createTeam(uid(14), period.id));
    assert.equal(await status(beforeCreate.id), "CANCELLED");

    const faculty = await prisma.faculty.findFirstOrThrow({ where: { user: { email: "farhana.islam@gub-thesis.test" } }, select: api.facultyRulesSelect });
    const application = { researchInterests: "Testing", groupSkills: "Testing", motivation: "Testing" };
    const lockInvite = await invite(14, ownTeam, 10);
    await prisma.application.create({ data: { ...application, groupId: ownTeam.id, facultyId: faculty.id, status: "REJECTED" } });
    denied(await team.acceptInvitation(uid(10), lockInvite.id), "LOCKED");
    denied(await team.dissolveSoloTeam(uid(14), ownTeam.id), "LOCKED");
    await prisma.thesisGroup.update({ where: { id: b.id }, data: { allocatedFacultyId: faculty.id } });
    denied(await team.sendInvitation(uid(1), b.id, people[10].studentCode), "LOCKED");
    const managed = await api.loadApplicant(prisma, uid(2));
    assert.equal(managed.canSubmit, false);
    assert.equal(api.evaluateGroupReadiness(managed.context, null).checks[0].key, "managed-team");
    assert.equal(api.evaluateForFaculty(managed.context, api.toFacultyRules(faculty), null).checks[0].key, "managed-team");
    const blocked = await api.submitSupervisorApplication(uid(2), faculty.id, application);
    denied(blocked, "NOT_ELIGIBLE");
    assert.match(blocked.reasons.join(" "), /revised proposal workflow/);

    const legacyLeader = await prisma.user.findUniqueOrThrow({ where: { email: "arif.hasan@gub-thesis.test" } });
    const legacy = await api.loadApplicant(prisma, legacyLeader.id);
    assert.equal(legacy.context.isManagedTeam, false);
    denied(await team.sendInvitation(legacyLeader.id, legacy.group.id, people[10].studentCode), "UNAVAILABLE");
    await prisma.application.updateMany({ where: { groupId: legacy.group.id, status: "PENDING" }, data: { status: "REJECTED" } });
    const history = await prisma.application.findMany({ where: { groupId: legacy.group.id }, orderBy: { id: "asc" } });
    ok(await api.submitSupervisorApplication(legacyLeader.id, faculty.id, application));
    const historyAfter = await prisma.application.findMany({ where: { id: { in: history.map(row => row.id) } }, orderBy: { id: "asc" } });
    assert.deepEqual(historyAfter, history);
    console.log("PASS leadership and joining cancel invitations, history/allocation locks and legacy-only application submission");

    const carry = await invite(12, transferPending, 10);
    await prisma.academicPeriod.update({ where: { id: period.id }, data: { status: "ARCHIVED" } });
    denied(await team.acceptInvitation(uid(10), carry.id), "PERIOD_CHANGED");
    denied(await team.createTeam(uid(10), period.id), "PERIOD_CHANGED");
    const next = await prisma.academicPeriod.create({ data: {
      academicYear: 2031, semester: "SUMMER", status: "CURRENT",
      teamFormationOpensAt: open, teamFormationClosesAt: deadline, teamReorganizationDeadlineAt: close,
      proposalSubmissionOpensAt: close, proposalSubmissionClosesAt: deadline,
    } });
    now = close;
    denied(await team.createTeam(uid(0), next.id), "ALREADY_MEMBER");
    denied(await team.leaveTeam(uid(11), transferPending.id, ok(await team.getCurrentTeam(uid(11))).id), "PERIOD_CHANGED");
    const laterTeam = ok(await team.createTeam(uid(10), next.id));
    const afterCutoff = await invite(10, laterTeam, 9);
    ok(await team.acceptInvitation(uid(9), afterCutoff.id));
    denied(await team.leaveTeam(uid(9), laterTeam.id, ok(await team.getCurrentTeam(uid(9))).id), "WINDOW_CLOSED");
    assert.equal((await active(laterTeam)).filter(m => m.role === "LEADER").length, 1);
    for (const group of await prisma.thesisGroup.findMany({ where: { academicPeriodId: { not: null } } })) {
      const roster = await active(group);
      if (group.status === "DISBANDED") assert.equal(roster.length, 0);
      else {
        assert.ok(roster.length >= 1 && roster.length <= 3);
        assert.equal(roster.filter(m => m.role === "LEADER").length, 1);
      }
    }
    assert.equal(sqlite.pragma("integrity_check", { simple: true }), "ok");
    assert.deepEqual(sqlite.pragma("foreign_key_check"), []);
    console.log("PASS no current and previous period locks, global membership, independently ordered deadlines and integrity");
  } finally {
    await prisma.$disconnect();
    sqlite.close();
  }
}

if (process.argv[2] === "--worker") await worker(...process.argv.slice(3));
else await verify(process.argv[2]);
