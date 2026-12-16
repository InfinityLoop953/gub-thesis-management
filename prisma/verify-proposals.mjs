import assert from "node:assert/strict";
import { fork, spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import Database from "better-sqlite3";
import { build } from "esbuild";

const script = fileURLToPath(import.meta.url);
const id = () => randomBytes(12).toString("hex");
const fixtureEmail = n => `proposal${n}@gub-thesis.test`;
const input = { title: "A fictional thesis", problemStatement: "A problem.\n\nA second paragraph.", motivation: "To investigate." };

async function worker(bundle, payload) {
  const api = await import(pathToFileURL(bundle).href);
  const command = JSON.parse(payload);
  try {
    const go = once(process, "message");
    process.send("ready");
    await go;
    if (command.kind === "withdraw") {
      await api.proposalOperations.withdraw(command.userId, command.proposalId);
      process.send({ ok: true });
    } else {
      const result = command.kind === "accept"
        ? await api.teamOperations.acceptInvitation(command.userId, command.invitation)
        : command.kind === "legacy"
          ? await api.submitSupervisorApplication(command.userId, command.facultyId, command.data)
          : await api.proposalOperations.submit(command.userId, command.revision, command.data);
      process.send({ ok: "ok" in result ? result.ok : true, code: result.code });
    }
  } catch (error) {
    process.send({ ok: false, code: error.code ?? error.message });
  } finally {
    await api.prisma.$disconnect();
    process.disconnect();
  }
}

async function race(bundle, commands) {
  const children = commands.map(command => fork(script, ["--worker", bundle, JSON.stringify(command)], {
    stdio: ["ignore", "inherit", "inherit", "ipc"],
  }));
  const receive = child => Promise.race([
    once(child, "message").then(([value]) => value),
    once(child, "exit").then(([code]) => { throw new Error(`Worker exited before responding (${code})`); }),
  ]);
  try {
    assert.deepEqual(await Promise.all(children.map(receive)), ["ready", "ready"]);
    const results = Promise.all(children.map(receive));
    children.forEach(child => child.send("go"));
    return await results;
  } finally {
    children.forEach(child => { if (child.connected) child.disconnect(); });
  }
}

async function verify(baseline) {
  const tag = randomUUID();
  const path = `prisma/i-owner-${tag}.db`;
  const bundle = resolve(`out/i2-verify-${tag}.mjs`);
  assert.ok(!existsSync(path));
  mkdirSync("out", { recursive: true });
  const dbSource = new Database(baseline, { readonly: true, fileMustExist: true });
  try {
    await dbSource.backup(path);
  } finally {
    dbSource.close();
  }
  process.env.DATABASE_URL = `file:./${path}`;
  const demo = spawnSync(process.execPath, ["prisma/setup-proposal-demo.mjs"], {
    env: { ...process.env, SEED_USER_PASSWORD: randomUUID() }, encoding: "utf8",
  });
  assert.equal(demo.status, 0, demo.stderr);
  const sqlite = new Database(path, { fileMustExist: true });
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("journal_mode = WAL");
  await build({
    stdin: { contents: `
      export { prisma } from './src/lib/prisma';
      export { proposalOperations, createProposalOperations } from './src/lib/proposals/operations';
      export { getProposal, listProposals } from './src/lib/proposals/queries';
      export { submitSupervisorApplication } from './src/lib/applications/submit';
      export { teamOperations } from './src/lib/student-teams/operations';
    `, resolveDir: process.cwd() },
    outfile: bundle, bundle: true, format: "esm", platform: "node", packages: "external",
    plugins: [{ name: "server-boundary", setup(builder) {
      builder.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "stub" }));
      builder.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "" }));
    } }],
  });
  const api = await import(pathToFileURL(bundle).href);
  const { prisma, proposalOperations: ops, teamOperations: teams } = api;
  let passed = 0;
  function pass(label) { passed++; console.log("PASS " + label); }
  try {
    const people = {};
    for (let n = 1; n <= 9; n++) {
      people[n] = await prisma.student.findFirstOrThrow({ where: { user: { email: fixtureEmail(n) } } });
    }
    const [faculty, zero] = await prisma.faculty.findMany({ orderBy: { employeeCode: "asc" } });
    const cell = await prisma.researchCell.findUniqueOrThrow({ where: { code: "DEMO-PROPOSALS" } });
    const noHead = await prisma.researchCell.findUniqueOrThrow({ where: { code: "DEMO-NO-HEAD" } });
    const otherCell = await prisma.researchCell.findUniqueOrThrow({ where: { code: "DEMO-OTHER" } });
    const inactive = await prisma.researchCell.findUniqueOrThrow({ where: { code: "DEMO-INACTIVE" } });
    const period = await prisma.academicPeriod.findFirstOrThrow({ where: { status: "CURRENT" } });
    const data = { ...input, researchCellId: cell.id, preferredFacultyId: faculty.id };
    const submit = async (n, fields = data, service = ops) => {
      const { revision } = await service.preview(people[n].userId);
      return service.submit(people[n].userId, revision, fields);
    };
    const deny = (n, code, fields = data, service = ops) => assert.rejects(() => submit(n, fields, service), { code });
    const invitation = await prisma.teamInvitation.findFirstOrThrow();
    const teamOf = n => prisma.groupMember.findFirstOrThrow({ where: { studentId: people[n].id, status: "ACTIVE" } });
    const count = () => prisma.thesisProposal.count();

    await deny(3, "LEADER");
    await deny(7, "PROFILE");
    await deny(9, "PERIOD");
    await assert.rejects(() => ops.preview(id()), { code: "ACCOUNT" });
    const p3 = people[3];
    for (const state of [{ isActive: false }, { isActive: true, studentApprovedAt: null }]) {
      await prisma.user.update({ where: { id: p3.userId }, data: state });
      await deny(2, "PROFILE");
    }
    await prisma.user.update({ where: { id: p3.userId }, data: { studentApprovedAt: new Date() } });
    await prisma.student.update({ where: { id: p3.id }, data: { cgpa: null } });
    await deny(2, "PROFILE");
    await prisma.student.update({ where: { id: p3.id }, data: { cgpa: p3.cgpa } });
    const policy = await prisma.eligibilityPolicy.delete({ where: { id: 1 } });
    await deny(1, "POLICY");
    await prisma.eligibilityPolicy.create({ data: policy });
    pass("leader-only, ineligible, incomplete, inactive and unapproved participants, previous period and missing policy");

    for (const invalid of [id(), noHead.id, inactive.id]) await deny(1, "CELL", { ...data, researchCellId: invalid });
    await deny(1, "FACULTY", { ...data, preferredFacultyId: zero.id });
    await prisma.faculty.update({ where: { id: zero.id }, data: { revisedTeamLimit: 3 } });
    await deny(1, "FACULTY", { ...data, researchCellId: otherCell.id, preferredFacultyId: zero.id });
    const reviewedChoice = (await ops.preview(people[1].userId)).revision;
    await prisma.user.update({ where: { id: zero.userId }, data: { isActive: false } });
    await assert.rejects(() => ops.submit(people[1].userId, reviewedChoice, { ...data, preferredFacultyId: zero.id }), { code: "FACULTY" });
    await prisma.user.update({ where: { id: zero.userId }, data: { isActive: true } });
    await prisma.user.update({ where: { id: faculty.userId }, data: { isActive: false } });
    await deny(1, "CELL");
    await prisma.user.update({ where: { id: faculty.userId }, data: { isActive: true } });
    await deny(1, "WINDOW", data, api.createProposalOperations(prisma, () => new Date(period.proposalSubmissionOpensAt.getTime() - 1)));
    await deny(1, "WINDOW", data, api.createProposalOperations(prisma, () => period.proposalSubmissionClosesAt));
    assert.equal((await prisma.teamInvitation.findUniqueOrThrow({ where: { id: invitation.id } })).status, "PENDING");
    assert.equal(await count(), 0);
    pass("selection revalidation, missing Head, zero and wrong affiliation, exact closed boundaries and no rollback side effects");

    const soloTeam = await teamOf(1);
    await prisma.thesisGroup.update({ where: { id: soloTeam.groupId }, data: { allocatedFacultyId: faculty.id } });
    await deny(1, "CONFLICT");
    await prisma.thesisGroup.update({ where: { id: soloTeam.groupId }, data: { allocatedFacultyId: null } });
    const legacy = await prisma.thesisGroup.findFirstOrThrow({ where: { academicPeriodId: null } });
    const legacyRecord = await prisma.application.findFirstOrThrow({ where: { groupId: legacy.id } });
    const historic = await prisma.groupMember.create({ data: {
      groupId: legacy.id, studentId: people[1].id, status: "LEFT",
      joinedAt: new Date(legacyRecord.submittedAt.getTime() - 1000), leftAt: new Date(legacyRecord.submittedAt.getTime() + 1000),
    } });
    await deny(1, "CONFLICT");
    await prisma.groupMember.update({ where: { id: historic.id }, data: { leftAt: legacyRecord.submittedAt } });
    await prisma.application.update({ where: { id: legacyRecord.id }, data: { submittedById: people[1].id } });
    await deny(1, "CONFLICT");
    await prisma.application.update({ where: { id: legacyRecord.id }, data: { submittedById: legacyRecord.submittedById } });
    await prisma.faculty.update({ where: { id: faculty.id }, data: { minCgpa: 4, maxSupervisionCapacity: 0 } });
    sqlite.exec(`CREATE TRIGGER fail_invitation BEFORE UPDATE ON TeamInvitation BEGIN SELECT RAISE(ABORT,'forced rollback'); END`);
    await assert.rejects(() => submit(1));
    assert.equal(await count(), 0);
    assert.equal(await prisma.thesisProposalParticipant.count(), 0);
    assert.equal((await prisma.teamInvitation.findUniqueOrThrow({ where: { id: invitation.id } })).status, "PENDING");
    sqlite.exec("DROP TRIGGER fail_invitation");
    pass("known allocation and historical legacy conflicts, bounded unrelated history and forced full rollback");

    const solo = await submit(1, data, api.createProposalOperations(prisma, () => period.proposalSubmissionOpensAt));
    const pair = await submit(2, { ...data, preferredFacultyId: zero.id });
    const trio = await submit(4);
    const proposals = [solo, pair, trio];
    for (let index = 0; index < proposals.length; index++) {
      const rows = await prisma.thesisProposalParticipant.findMany({ where: { proposalId: proposals[index].id } });
      assert.equal(rows.length, index + 1);
      if (!index) assert.equal(rows[0].phone, null);
    }
    await deny(1, "CONFLICT");
    const soloClaim = await prisma.thesisProposalParticipant.findFirstOrThrow({ where: { proposalId: solo.id } });
    await assert.rejects(() => prisma.thesisProposalParticipant.create({
      data: { ...soloClaim, proposalId: pair.id },
    }), { code: "P2002" });
    await prisma.faculty.update({ where: { id: faculty.id }, data: { revisedTeamLimit: 0 } });
    await prisma.researchCell.update({ where: { id: cell.id }, data: { name: "Changed cell name", isActive: false } });
    const kept = await api.getProposal(people[1].userId, solo.id);
    assert.equal(kept.status, "SUBMITTED");
    assert.equal(kept.researchCellName, cell.name);
    assert.equal(kept.reviewAvailable, false);
    await prisma.researchCell.update({ where: { id: cell.id }, data: { name: cell.name, isActive: true } });
    await prisma.faculty.update({ where: { id: faculty.id }, data: { revisedTeamLimit: null } });
    assert.equal((await prisma.teamInvitation.findUniqueOrThrow({ where: { id: invitation.id } })).status, "CANCELLED");
    assert.equal((await teams.dissolveSoloTeam(people[1].userId, soloTeam.groupId)).code, "LOCKED");
    const member3 = await teamOf(3);
    assert.equal((await teams.leaveTeam(people[3].userId, member3.groupId, member3.id)).code, "LOCKED");
    assert.equal((await teams.transferLeadership(people[2].userId, member3.groupId, member3.id)).code, "LOCKED");
    await assert.rejects(() => ops.withdraw(people[3].userId, pair.id), { code: "LEADER" });
    assert.equal((await api.getProposal(people[3].userId, pair.id)).title, data.title);
    assert.equal(await api.getProposal(people[8].userId, pair.id), null);
    assert.equal(JSON.stringify(await api.getProposal(people[2].userId, pair.id)).includes(fixtureEmail(3)), false);
    pass("solo, pair and trio submissions, exact opening, nullable phone, non-reserving limits, informational screening, privacy and roster locks");

    const old = await api.getProposal(people[3].userId, pair.id);
    await ops.withdraw(people[2].userId, pair.id);
    await assert.rejects(() => ops.withdraw(people[2].userId, pair.id), { code: "WITHDRAW" });
    assert.equal(await prisma.thesisProposalParticipant.count({ where: { proposalId: pair.id, releasedAt: null } }), 0);
    assert.ok((await teams.leaveTeam(people[3].userId, member3.groupId, member3.id)).ok);
    await prisma.user.update({ where: { id: people[3].userId }, data: { name: "Changed after submission" } });
    assert.deepEqual((await api.getProposal(people[3].userId, pair.id)).participants, old.participants);
    const next = await submit(2, { ...data, title: "A distinct second attempt" });
    assert.notEqual(next.id, pair.id);
    assert.equal((await api.getProposal(people[2].userId, pair.id)).title, data.title);
    await prisma.academicPeriod.update({ where: { id: period.id }, data: { status: "ARCHIVED" } });
    await ops.withdraw(people[1].userId, solo.id);
    assert.equal((await prisma.teamInvitation.findUniqueOrThrow({ where: { id: invitation.id } })).status, "CANCELLED");
    assert.equal((await teams.dissolveSoloTeam(people[1].userId, soloTeam.groupId)).code, "PERIOD_CHANGED");
    await prisma.academicPeriod.update({ where: { id: period.id }, data: { status: "CURRENT" } });
    pass("withdrawal, release, resubmission, immutable attempts, former participant history and archived-period withdrawal");

    const pendingAnother = await prisma.teamInvitation.create({ data: {
      groupId: soloTeam.groupId, inviterId: people[1].id, recipientId: people[8].id,
    } });
    const revision = (await ops.preview(people[1].userId)).revision;
    const results = await race(bundle, [
      { kind: "accept", userId: people[8].userId, invitation: pendingAnother.id },
      { kind: "submit", userId: people[1].userId, revision, data },
    ]);
    assert.equal(results.filter(r => r.ok).length, 1);
    if (results[0].ok) {
      await assert.rejects(() => ops.submit(people[1].userId, revision, data), { code: "STALE" });
    } else {
      assert.equal((await teams.acceptInvitation(people[8].userId, pendingAnother.id)).ok, false);
      const newest = await prisma.thesisProposal.findFirstOrThrow({ where: { teamId: soloTeam.groupId, status: "SUBMITTED" } });
      await ops.withdraw(people[1].userId, newest.id);
      await prisma.teamInvitation.create({ data: { groupId: soloTeam.groupId, inviterId: people[1].id, recipientId: people[8].id } });
      const invite = await prisma.teamInvitation.findFirstOrThrow({ where: { recipientId: people[8].id, status: "PENDING" } });
      const stale = (await ops.preview(people[1].userId)).revision;
      assert.ok((await teams.acceptInvitation(people[8].userId, invite.id)).ok);
      await assert.rejects(() => ops.submit(people[1].userId, stale, data), { code: "STALE" });
    }
    assert.equal(await api.getProposal(people[8].userId, solo.id), null);
    const latestRevision = (await ops.preview(people[1].userId)).revision;
    const duplicate = await race(bundle, [1, 2].map(() => ({ kind: "submit", userId: people[1].userId, revision: latestRevision, data })));
    assert.equal(duplicate.filter(x => x.ok).length, 1);
    pass("independent-process roster and proposal race, stale preview, later teammate privacy and simultaneous submissions");

    // Simulate an out-of-band roster correction to exercise the reciprocal legacy guard.
    const legacyLeader = await prisma.groupMember.findFirstOrThrow({ where: { groupId: legacy.id, role: "LEADER" } });
    const moved = await teamOf(5);
    await prisma.application.update({ where: { id: legacyRecord.id }, data: { status: "REJECTED" } });
    await prisma.faculty.update({ where: { id: faculty.id }, data: { minCgpa: 0, maxSupervisionCapacity: 5 } });
    await prisma.$transaction([
      prisma.groupMember.update({ where: { id: legacyLeader.id }, data: { status: "LEFT", leftAt: new Date() } }),
      prisma.groupMember.update({ where: { id: moved.id }, data: { status: "LEFT", leftAt: new Date() } }),
      prisma.groupMember.create({ data: { studentId: people[5].id, groupId: legacy.id, role: "LEADER" } }),
    ]);
    const legacyInput = { researchInterests: "Demo interests", groupSkills: "Demo skills", motivation: "Demo motivation", proposedTopic: null };
    const blocked = await api.submitSupervisorApplication(people[5].userId, faculty.id, legacyInput);
    assert.equal(blocked.ok, false);
    assert.match(blocked.reasons?.join(" ") ?? "", /pending revised proposal or continuing thesis/);
    const legacyCommand = { kind: "legacy", userId: people[5].userId, facultyId: faculty.id, data: legacyInput };
    const releaseRace = await race(bundle, [
      { kind: "withdraw", userId: people[4].userId, proposalId: trio.id }, legacyCommand,
    ]);
    assert.ok(releaseRace[0].ok);
    assert.equal(await prisma.thesisProposalParticipant.count({ where: { proposalId: trio.id, releasedAt: null } }), 0);
    if (!releaseRace[1].ok) assert.ok((await api.submitSupervisorApplication(people[5].userId, faculty.id, legacyInput)).ok);
    const inLegacy = await teamOf(5);
    await prisma.$transaction([
      prisma.groupMember.update({ where: { id: inLegacy.id }, data: { status: "LEFT", leftAt: new Date() } }),
      prisma.groupMember.create({ data: { studentId: people[5].id, groupId: moved.groupId } }),
    ]);
    const legacyConflicts = await race(bundle, [
      legacyCommand,
      { kind: "submit", userId: people[4].userId, revision: (await ops.preview(people[4].userId)).revision, data },
    ]);
    assert.ok(legacyConflicts.every(result => !result.ok));
    assert.equal(await prisma.thesisProposal.count({ where: { teamId: moved.groupId, status: "SUBMITTED" } }), 0);
    assert.equal(sqlite.pragma("integrity_check", { simple: true }), "ok");
    assert.deepEqual(sqlite.pragma("foreign_key_check"), []);
    pass("cross-workflow conflicts in both directions, concurrent release and legacy submission, and SQLite integrity");
    console.log(`${passed} proposal scenario groups passed.`);
  } finally {
    sqlite.close();
    await prisma.$disconnect();
  }
}

if (process.argv[2] === "--worker") await worker(process.argv[3], process.argv[4]);
else await verify(process.argv[2] ?? "prisma/i2-fresh.db");
