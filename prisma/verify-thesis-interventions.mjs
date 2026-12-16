import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createTransferFixture } from "./transfer-test-fixture.mjs";

const script = fileURLToPath(import.meta.url);
const baseline = "prisma/k4-fresh.db";
// Each fixture uses a separate Prisma client and database within this verifier.
process.env.NODE_ENV = "production";
const explanation = "Fictional consultation with the team and eligible replacement.";
const decision = replacementId => ({ decision: "APPROVE", replacementId, explanation, confirmed: true, consulted: true });
const withdraw = overrides => ({ reason: "Fictional individual withdrawal.", confirmed: true, consulted: true,
  confirmEnding: false, replacementLeaderId: null, ...overrides });

function runJob(api, job) {
  if (job.kind === "withdraw") return api.recordThesisWithdrawal(...job.args);
  if (job.kind === "reassign") return api.reassignmentOperations.decide(...job.args);
  if (job.kind === "transfer") return api.transferOperations.execute(...job.args);
  if (job.kind === "allocate") return api.reviewOperations.approve(...job.args);
  if (job.kind === "clear") return api.clearWithdrawalRestriction(...job.args);
  throw new Error("Unknown test job");
}

async function worker(bundle, serialized) {
  const api = await import(pathToFileURL(bundle).href);
  try {
    const ready = once(process, "message");
    process.send("ready");
    await ready;
    await runJob(api, JSON.parse(serialized));
    process.send({ ok: true });
  } catch (error) {
    process.send({ ok: false, message: error.message, code: error.code });
  } finally {
    await api.prisma.$disconnect();
    process.disconnect();
  }
}

async function processes(bundle, jobs, ordered = false) {
  const children = jobs.map(job => fork(script, ["--worker", bundle, JSON.stringify(job)], { stdio: ["ignore", "inherit", "inherit", "ipc"] }));
  const receive = child => Promise.race([
    once(child, "message").then(([value]) => value),
    once(child, "exit").then(([code]) => { throw new Error(`Worker exited before reporting (${code})`); }),
  ]);
  const run = child => {
    const result = receive(child);
    child.send("go");
    return result;
  };
  try {
    assert.deepEqual(await Promise.all(children.map(receive)), jobs.map(() => "ready"));
    if (!ordered) return await Promise.all(children.map(run));
    const results = [];
    for (const child of children) results.push(await run(child));
    return results;
  } finally { children.forEach(child => { if (child.connected) child.disconnect(); }); }
}

async function isolated(source, check) {
  const f = await createTransferFixture(source);
  const { prisma, api } = f;
  f.row = n => prisma.continuingThesis.findUniqueOrThrow({ where: { id: f.theses.get(n).id } });
  f.withdrawalTarget = async n => {
    const participant = await f.participation(n);
    const thesis = await prisma.continuingThesis.findUniqueOrThrow({ where: { id: participant.thesisId } });
    return { thesisId: thesis.id, participationId: participant.id, revision: thesis.managementRevision };
  };
  f.open = async n => {
    const thesis = await f.row(n);
    return api.reassignmentOperations.open(f.admin.id, thesis.id, thesis.managementRevision, "Private fictional reassignment reason.");
  };
  f.makeTransfer = async () => {
    const row = await api.transferOperations.create(f.admin.id, await f.plan(2, 14, 3), "Fictional compatible transfer.");
    await api.transferOperations.decide(f.kamal.userId, row.id, "APPROVED", "", true);
    await api.transferOperations.decide(f.sara.userId, row.id, "APPROVED", "", true);
    return row.id;
  };
  f.startProposal = async n => {
    const p = await prisma.thesisProposal.findFirstOrThrow({ where: { title: `Demo review proposal ${n}` } });
    const target = { cellId: p.researchCellId, proposalId: p.id, revision: p.reviewRevision };
    await api.reviewOperations.start(f.farhana.userId, target);
    return { ...target, revision: target.revision + 1 };
  };
  f.approval = faculty => ({ supervisorId: faculty.id, confirmed: true, consultation: true, archivedAcknowledged: false,
    feedback: "", alternativeReason: "Fictional team agreement.", alternativeAgreed: true, selfConsultation: false });
  try {
    await check(f);
    assert.equal(f.db.pragma("integrity_check", { simple: true }), "ok");
    assert.deepEqual(f.db.pragma("foreign_key_check"), []);
  } finally { await prisma.$disconnect(); f.db.close(); }
}

async function reassignment(f) {
  const { prisma, api, db, admin, farhana, kamal, rafi, sara } = f;
  const ops = api.reassignmentOperations;
  const first = await f.open(2);
  const original = await f.row(2);
  const before = await prisma.thesisProposal.findUniqueOrThrow({ where: { id: original.proposalId }, include: { participants: true } });
  const transferId = await f.makeTransfer();
  await api.reviseTopic(kamal.userId, original.id, 0, {
    title: "Fictional topic before reassignment", description: "Fictional scope.", reason: "Agreed offline.", confirmed: true,
  });
  for (const actor of [admin.id, kamal.userId, rafi.userId]) {
    await assert.rejects(() => ops.decide(actor, first.id, decision(sara.id)), /authority|unavailable/i);
  }
  await assert.rejects(() => f.open(2), /already has an open/i);
  await assert.rejects(() => ops.decide(farhana.userId, first.id, decision(farhana.id)), /themselves/);
  await assert.rejects(() => ops.decide(farhana.userId, first.id, decision(kamal.id)), /different/);
  await prisma.user.update({ where: { id: sara.userId }, data: { isActive: false } });
  await assert.rejects(() => ops.decide(farhana.userId, first.id, decision(sara.id)), /active replacement/);
  await prisma.user.update({ where: { id: sara.userId }, data: { isActive: true } });
  const main = before.researchCellId;
  await prisma.researchCellFaculty.delete({ where: { researchCellId_facultyId: { researchCellId: main, facultyId: rafi.id } } });
  await assert.rejects(() => ops.decide(farhana.userId, first.id, decision(rafi.id)), /affiliated/);
  await prisma.faculty.update({ where: { id: sara.id }, data: { revisedTeamLimit: 2 } });
  await assert.rejects(() => ops.decide(farhana.userId, first.id, decision(sara.id)), /capacity/);
  await prisma.faculty.update({ where: { id: sara.id }, data: { revisedTeamLimit: null } });
  await prisma.researchCellFaculty.update({
    where: { researchCellId_facultyId: { researchCellId: main, facultyId: farhana.id } }, data: { isHead: false },
  });
  await assert.rejects(() => ops.decide(farhana.userId, first.id, decision(sara.id)), /Head authority/);
  assert.equal((await prisma.supervisorReassignmentCase.findUniqueOrThrow({ where: { id: first.id } })).status, "PENDING");
  await prisma.researchCellFaculty.update({
    where: { researchCellId_facultyId: { researchCellId: main, facultyId: farhana.id } }, data: { isHead: true },
  });
  await prisma.user.update({ where: { id: kamal.userId }, data: { isActive: false } });
  await prisma.researchCellFaculty.delete({ where: { researchCellId_facultyId: { researchCellId: main, facultyId: kamal.id } } });
  await prisma.academicPeriod.update({ where: { id: before.academicPeriodId }, data: { status: "ARCHIVED" } });
  db.exec("CREATE TRIGGER k4_reassign_failure BEFORE UPDATE OF status ON SupervisorReassignmentCase WHEN NEW.status='EXECUTED' BEGIN SELECT RAISE(ABORT,'forced reassignment failure'); END");
  await assert.rejects(() => ops.decide(farhana.userId, first.id, decision(sara.id)));
  assert.deepEqual(await f.row(2), original);
  assert.equal((await prisma.supervisorReassignmentCase.findUniqueOrThrow({ where: { id: first.id } })).status, "PENDING");
  db.exec("DROP TRIGGER k4_reassign_failure");
  await ops.decide(farhana.userId, first.id, decision(sara.id));
  const result = await f.row(2);
  assert.equal(result.supervisorId, sara.id);
  assert.equal(result.initialSupervisorId, kamal.id);
  assert.equal(result.managementRevision, original.managementRevision + 1);
  await prisma.user.update({ where: { id: kamal.userId }, data: { isActive: true } });
  assert.equal(await api.getSupervisedThesis(kamal.userId, original.id), null);
  assert.equal((await api.getSupervisedThesis(sara.userId, original.id)).topicRevisions[0].title, "Fictional topic before reassignment");
  assert.deepEqual(await prisma.thesisProposal.findUniqueOrThrow({ where: { id: original.proposalId }, include: { participants: true } }), before);
  await assert.rejects(() => api.transferOperations.execute(admin.id, transferId, true), /stale case/i);
  const loads = await api.supervisionWorkloads(prisma, [kamal.id, sara.id]);
  assert.equal(loads.get(kamal.id).teams.size, 0);
  assert.equal(loads.get(sara.id).teams.size, 3);
  const rejected = await f.open(16);
  await ops.decide(farhana.userId, rejected.id, { ...decision(""), decision: "REJECT" });
  assert.equal((await prisma.supervisorReassignmentCase.findUniqueOrThrow({ where: { id: rejected.id } })).status, "REJECTED");
  const cancelled = await f.open(16);
  await ops.cancel(admin.id, cancelled.id, "Fictional request cancelled.");
  await assert.rejects(() => ops.decide(farhana.userId, cancelled.id, decision(sara.id)), /already resolved/);
  console.log("PASS reassignment authority, archived origin, unavailable outgoing supervisor, capacity, history and atomic rollback.");
}

async function withdrawal(f) {
  const { api, prisma, admin, db, kamal } = f;
  const snapshot = () => ["ContinuingThesis", "ContinuingThesisParticipant", "GroupMember", "ContinuingThesisWithdrawal", "WithdrawalClearance"]
    .map(table => db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all());
  const old = await f.row(2);
  const history = await prisma.thesisProposal.findUniqueOrThrow({ where: { id: old.proposalId }, include: { participants: true } });
  const leader = await f.withdrawalTarget(2);
  await assert.rejects(() => api.recordThesisWithdrawal(admin.id, leader, withdraw()), /replacement leader/);
  const member = await f.participation(3);
  const input = withdraw({ replacementLeaderId: member.membershipId });
  const before = snapshot();
  db.exec("CREATE TRIGGER k4_withdrawal_failure BEFORE INSERT ON ContinuingThesisWithdrawal BEGIN SELECT RAISE(ABORT,'forced withdrawal failure'); END");
  await assert.rejects(() => api.recordThesisWithdrawal(admin.id, leader, input));
  assert.deepEqual(snapshot(), before);
  db.exec("DROP TRIGGER k4_withdrawal_failure");
  const outcomes = await processes(f.bundle, Array.from({ length: 2 }, () => ({ kind: "withdraw", args: [admin.id, leader, input] })));
  assert.equal(outcomes.filter(row => row.ok).length, 1, JSON.stringify(outcomes));
  assert.match(outcomes.find(row => !row.ok).message, /changed|already ended/i);
  assert.equal((await f.participation(3)).membership.role, "LEADER");
  assert.equal((await api.supervisionWorkloads(prisma, [kamal.id])).get(kamal.id).teams.size, 1);
  assert.equal(await api.getCurrentStudentThesis((await f.student(2)).userId), null);
  assert.ok(await api.getCurrentStudentThesis((await f.student(3)).userId));
  const last = await f.withdrawalTarget(3);
  await prisma.student.update({ where: { id: member.studentId }, data: { completedCredits: 0, cgpa: null } });
  await assert.rejects(() => api.recordThesisWithdrawal(admin.id, last, withdraw()), /final participant/);
  await api.recordThesisWithdrawal(admin.id, last, withdraw({ confirmEnding: true }));
  assert.equal((await f.row(2)).endReason, "NO_PARTICIPANTS_AFTER_WITHDRAWAL");
  assert.equal((await api.supervisionWorkloads(prisma, [kamal.id])).get(kamal.id).teams.size, 0);
  assert.equal(await prisma.groupMember.count({ where: { groupId: old.teamId, status: "ACTIVE" } }), 0);
  assert.deepEqual(await prisma.thesisProposal.findUniqueOrThrow({ where: { id: old.proposalId }, include: { participants: true } }), history);
  console.log("PASS partial and final withdrawal, leader succession, exhaustion release, duplicate contention and late rollback.");
}

async function intervention(f) {
  const { prisma, api, admin, farhana, sara } = f;
  const mover = await f.student(6);
  const transfer = await api.transferOperations.create(admin.id, await f.plan(4, 14, 6), "Fictional transfer between teams.");
  await api.transferOperations.decide(sara.userId, transfer.id, "APPROVED", "", true);
  await api.transferOperations.execute(admin.id, transfer.id, true);
  const attempt = await prisma.thesisProposal.findFirstOrThrow({ where: { title: "Demo review proposal 13" } });
  await api.proposalOperations.withdraw((await f.student(13)).userId, attempt.id);
  assert.equal((await api.getOwnWithdrawalHistory(mover.userId)).history.length, 0);
  assert.equal((await api.getOwnWithdrawalHistory((await f.student(13)).userId)).history.length, 0);
  const first = await f.withdrawalTarget(6);
  await api.recordThesisWithdrawal(admin.id, first, withdraw());
  assert.equal((await api.getOwnWithdrawalHistory(mover.userId)).hold, false);
  const period = await prisma.academicPeriod.findFirstOrThrow({ where: { status: "CURRENT" } });
  async function reenter() {
    assert.ok((await api.teamOperations.createTeam(mover.userId, period.id)).ok);
    const preview = await api.proposalOperations.preview(mover.userId);
    assert.equal(preview.code, null);
    const submitted = await api.proposalOperations.submit(mover.userId, preview.revision, {
      title: "Fictional return to study", problemStatement: "Fictional problem", motivation: "Fictional motivation",
      researchCellId: attempt.researchCellId, preferredFacultyId: sara.id,
    });
    const target = { cellId: attempt.researchCellId, proposalId: submitted.id, revision: 0 };
    await api.reviewOperations.start(farhana.userId, target);
    await api.reviewOperations.approve(farhana.userId, { ...target, revision: 1 }, f.approval(sara));
    return f.withdrawalTarget(6);
  }
  const second = await reenter();
  await api.recordThesisWithdrawal(admin.id, second, withdraw({ confirmEnding: true }));
  assert.equal(await api.hasWithdrawalRestriction(prisma, [mover.id]), true);
  assert.equal((await api.teamOperations.createTeam(mover.userId, period.id)).code, "CLEARANCE");
  const inviter = await f.student(13);
  const team = await prisma.groupMember.findFirstOrThrow({ where: { studentId: inviter.id, status: "ACTIVE" } });
  assert.equal((await api.teamOperations.sendInvitation(inviter.userId, team.groupId, mover.studentCode)).code, "UNAVAILABLE");
  const invite = await prisma.teamInvitation.create({ data: { groupId: team.groupId, inviterId: inviter.id, recipientId: mover.id } });
  assert.equal((await api.teamOperations.acceptInvitation(mover.userId, invite.id)).code, "CLEARANCE");
  assert.ok((await api.teamOperations.declineInvitation(mover.userId, invite.id)).ok);
  const managed = await prisma.thesisGroup.create({
    data: { name: "Controlled held participant roster", academicPeriodId: period.id,
      members: { create: { studentId: mover.id, role: "LEADER" } } },
    include: { members: true },
  });
  const blocked = await api.proposalOperations.preview(mover.userId);
  assert.equal(blocked.code, "CLEARANCE");
  await assert.rejects(() => api.proposalOperations.submit(mover.userId, blocked.revision, {
    title: "Fictional blocked study", problemStatement: "Question", motivation: "Motivation",
    researchCellId: attempt.researchCellId, preferredFacultyId: sara.id,
  }), { code: "CLEARANCE" });
  await prisma.groupMember.update({ where: { id: managed.members[0].id }, data: { status: "LEFT", leftAt: new Date() } });
  const legacy = await prisma.thesisGroup.create({
    data: { name: "Controlled held legacy roster", members: { create: { studentId: mover.id, role: "LEADER" } } },
    include: { members: true },
  });
  const legacyResult = await api.submitSupervisorApplication(mover.userId, sara.id, {
    researchInterests: "Fictional", groupSkills: "Fictional", motivation: "Fictional", proposedTopic: null,
  });
  assert.equal(legacyResult.code, "NOT_ELIGIBLE");
  assert.ok(legacyResult.reasons.some(reason => /Administrator clearance/.test(reason)));
  await prisma.groupMember.update({ where: { id: legacy.members[0].id }, data: { status: "LEFT", leftAt: new Date() } });
  await assert.rejects(() => api.clearWithdrawalRestriction(admin.id, mover.id, first.participationId, "Wrong interval."), /latest/);
  await api.clearWithdrawalRestriction(admin.id, mover.id, second.participationId, "Fictional clearance after consultation.");
  const previous = await prisma.withdrawalClearance.findFirstOrThrow({ where: { studentId: mover.id } });
  assert.equal(await api.hasWithdrawalRestriction(prisma, [mover.id]), false);
  const third = await reenter();
  const results = await processes(f.bundle, [
    { kind: "withdraw", args: [admin.id, third, withdraw({ confirmEnding: true })] },
    { kind: "clear", args: [admin.id, mover.id, second.participationId, "Stale duplicate."] },
  ], true);
  assert.equal(results[0].ok, true);
  assert.equal(results[1].ok, false);
  assert.match(results[1].message, /latest/);
  assert.equal((await api.getOwnWithdrawalHistory(mover.userId)).history.length, 3);
  assert.equal(await api.hasWithdrawalRestriction(prisma, [mover.id]), true);
  assert.deepEqual(await prisma.withdrawalClearance.findUnique({ where: { id: previous.id } }), previous);
  await api.clearWithdrawalRestriction(admin.id, mover.id, third.participationId, "Fictional subsequent clearance.");
  const fourth = await reenter();
  const reversed = await processes(f.bundle, [
    { kind: "clear", args: [admin.id, mover.id, third.participationId, "Old clearance resubmitted."] },
    { kind: "withdraw", args: [admin.id, fourth, withdraw({ confirmEnding: true })] },
  ], true);
  assert.equal(reversed[0].ok, false);
  assert.equal(reversed[1].ok, true);
  assert.equal(await api.hasWithdrawalRestriction(prisma, [mover.id]), true);
  console.log("PASS first, second and later withdrawals, real readmission after clearance, admission guards and stale clearance.");
}

async function orderTests(source) {
  for (const kind of ["reassign-allocation", "reassign-transfer", "withdraw-transfer"]) {
    for (const opposite of [false, true]) await isolated(source, async f => {
      const { prisma, api, bundle, admin, farhana, sara, rafi } = f;
      let jobs;
      if (kind === "reassign-allocation") {
        await prisma.faculty.update({ where: { id: sara.id }, data: { revisedTeamLimit: 3 } });
        const change = await f.open(16);
        const target = await f.startProposal(12);
        jobs = [
          { kind: "reassign", args: [farhana.userId, change.id, decision(sara.id)] },
          { kind: "allocate", args: [farhana.userId, target, f.approval(sara)] },
        ];
      } else {
        const transfer = { kind: "transfer", args: [admin.id, await f.makeTransfer(), true] };
        jobs = kind === "reassign-transfer" ?
          [{ kind: "reassign", args: [farhana.userId, (await f.open(2)).id, decision(rafi.id)] }, transfer] :
          [{ kind: "withdraw", args: [admin.id, await f.withdrawalTarget(3), withdraw()] }, transfer];
      }
      if (opposite) jobs.reverse();
      const results = await processes(bundle, jobs, true);
      assert.equal(results[0].ok, true, JSON.stringify(results));
      assert.match(results[1].message, /capacity|stale|changed/i);
      if (kind === "reassign-allocation") assert.equal((await api.supervisionWorkloads(prisma, [sara.id])).get(sara.id).teams.size, 3);
      const member = await f.student(3);
      const active = await prisma.continuingThesisParticipant.count({ where: { studentId: member.id, endedAt: null } });
      assert.equal(active, kind === "withdraw-transfer" && !opposite ? 0 : 1);
      const actualMembership = await prisma.groupMember.count({ where: { studentId: member.id, status: "ACTIVE" } });
      assert.equal(actualMembership, active);
      console.log(`PASS independent processes: ${jobs[0].kind} commits before ${jobs[1].kind}; incompatible action refused.`);
    });
  }
}

if (process.argv[2] === "--worker") await worker(process.argv[3], process.argv[4]);
else {
  const source = process.argv[2] ?? baseline;
  for (const check of [reassignment, withdrawal, intervention]) await isolated(source, check);
  await orderTests(source);
}
