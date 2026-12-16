import assert from "node:assert/strict";
import {
  approveDemoProposal, createSupervisionDemo, enrollDemoStudent, submitDemoProposal, topicInput, withdrawDemoStudent,
} from "./setup-supervision-demo.mjs";

const f = await createSupervisionDemo(process.argv[2]);
const { db, prisma, api, admin, farhana, kamal, rafi, sara, theses, student, participation, plan } = f;
const { transferOperations: transfers, reassignmentOperations: reassign } = api;
const faculty = [farhana, kamal, rafi, sara];
const row = id => prisma.continuingThesis.findUniqueOrThrow({ where: { id } });
const caseView = id => api.getTransferCase(id, { role: "ADMIN", id: admin.id });
const workload = async () => Object.fromEntries([...await api.supervisionWorkloads(prisma, faculty.map(actor => actor.id))]
  .map(([id, result]) => [id, result.teams.size]));
const frozenProposals = new Map();
const initialAssignments = new Map();
const assertions = [
  `SELECT studentId FROM GroupMember WHERE status='ACTIVE' GROUP BY studentId HAVING count(*)>1`,
  `SELECT studentId FROM ContinuingThesisParticipant WHERE endedAt IS NULL GROUP BY studentId HAVING count(*)>1`,
  `SELECT p.id FROM ContinuingThesisParticipant p JOIN ContinuingThesis t ON p.thesisId=t.id
     JOIN GroupMember m ON p.membershipId=m.id
     WHERE p.endedAt IS NULL AND (m.status<>'ACTIVE' OR m.leftAt IS NOT NULL OR p.studentId<>m.studentId OR t.teamId<>m.groupId OR t.endedAt IS NOT NULL)`,
  `SELECT m.id FROM GroupMember m JOIN ContinuingThesis t ON m.groupId=t.teamId
     WHERE m.status='ACTIVE' AND (t.endedAt IS NOT NULL OR NOT EXISTS (
       SELECT 1 FROM ContinuingThesisParticipant p WHERE p.membershipId=m.id AND p.thesisId=t.id AND p.endedAt IS NULL))`,
  `SELECT t.id FROM ContinuingThesis t WHERE t.endedAt IS NULL AND
     (SELECT count(*) FROM GroupMember m WHERE m.groupId=t.teamId AND m.status='ACTIVE' AND m.role='LEADER')<>1`,
  `SELECT x.proposalId FROM ThesisProposalParticipant x JOIN ThesisProposal p ON x.proposalId=p.id
     WHERE p.status='APPROVED' AND x.releasedAt IS NULL`,
];

async function invariants() {
  for (const sql of assertions) assert.deepEqual(db.prepare(sql).all(), []);
  for (const proposal of await prisma.thesisProposal.findMany({
    where: { status: "APPROVED" }, include: { participants: { orderBy: { studentId: "asc" } } },
  })) {
    if (frozenProposals.has(proposal.id)) assert.deepEqual(proposal, frozenProposals.get(proposal.id));
    else frozenProposals.set(proposal.id, proposal);
  }
  const counts = Object.fromEntries(faculty.map(actor => [actor.id, 0]));
  for (const thesis of await prisma.continuingThesis.findMany()) {
    const initial = [thesis.initialSupervisorId, thesis.initialSupervisorName];
    if (initialAssignments.has(thesis.id)) assert.deepEqual(initial, initialAssignments.get(thesis.id));
    else initialAssignments.set(thesis.id, initial);
    if (!thesis.endedAt) counts[thesis.supervisorId]++;
  }
  // This fixture has a pending legacy application and zero legacy final allocations.
  assert.equal(await prisma.thesisGroup.count({ where: { allocatedFacultyId: { not: null } } }), 0);
  assert.deepEqual(await workload(), counts);
  assert.deepEqual(db.pragma("foreign_key_check"), []);
}

const proposal = n => prisma.thesisProposal.findFirstOrThrow({ where: { title: `Demo review proposal ${n}` } });
async function prepare(from, to, n, supervisorIds, replacement) {
  const result = await transfers.create(admin.id, await plan(from, to, n, replacement), "Fictional lifecycle transfer.");
  for (const id of supervisorIds) await transfers.decide(id, result.id, "APPROVED", "", true);
  return result.id;
}

try {
  await invariants();
  const submitted = await proposal(1);
  const ongoing = await approveDemoProposal(f, submitted.id, farhana);
  const continued = await participation(1);
  const originalSubmitter = await student(1);
  assert.equal(continued.thesisId, ongoing.id);
  assert.equal(ongoing.initialSupervisorId, submitted.preferredFacultyId);
  const claims = await prisma.thesisProposalParticipant.findMany({ where: { proposalId: submitted.id } });
  assert.equal(claims.length, 1);
  assert.deepEqual(claims[0].releasedAt, ongoing.allocatedAt);
  assert.equal((await api.getCurrentStudentThesis(originalSubmitter.userId)).team.name, submitted.teamName);
  assert.ok(await api.getSupervisedThesis(farhana.userId, ongoing.id));
  assert.equal((await api.teamOperations.dissolveSoloTeam(originalSubmitter.userId, ongoing.teamId)).code, "LOCKED");
  await invariants();
  console.log("PASS A: proposal handoff, initial assignment, current views and ordinary roster protection.");

  const source = theses.get(2), destination = theses.get(12);
  const oldMembership = await participation(2);
  const mover = await student(2);
  assert.notEqual((await proposal(12)).preferredFacultyId, destination.initialSupervisorId);
  await api.reviseTopic(kamal.userId, source.id, 0, topicInput);
  await invariants();
  const counts = await workload();
  const completedTransfer = await prepare(2, 12, 2, [kamal.userId, sara.userId], 3);
  await transfers.execute(admin.id, completedTransfer, true);
  const received = await participation(2);
  const closed = await prisma.continuingThesisParticipant.findUniqueOrThrow({ where: { id: oldMembership.id }, include: { membership: true } });
  assert.equal(closed.endReason, "TRANSFERRED");
  assert.deepEqual(closed.endedAt, received.startedAt);
  assert.deepEqual(closed.membership.leftAt, received.membership.joinedAt);
  assert.equal(received.thesisId, destination.id);
  assert.equal((await row(source.id)).proposalId, source.proposalId);
  assert.equal((await row(destination.id)).proposalId, destination.proposalId);
  assert.equal((await api.getSupervisedThesis(kamal.userId, source.id)).topicRevisions[0].title, topicInput.title);
  assert.equal((await api.getCurrentStudentThesis(mover.userId)).title, (await proposal(12)).title);
  assert.ok(await api.getProposal(mover.userId, source.proposalId));
  assert.equal(await api.getProposal(mover.userId, destination.proposalId), null);
  assert.deepEqual(await workload(), counts);
  assert.equal((await api.getOwnWithdrawalHistory(mover.userId)).history.length, 0);
  await invariants();
  console.log("PASS B: topic, leader transfer, interval history, source privacy and unchanged workloads.");

  const receiving = theses.get(16);
  await api.reviseTopic(farhana.userId, receiving.id, 0, { ...topicInput, title: "Fictional topic that survives reassignment" });
  const pending = await reassign.open(admin.id, receiving.id, (await row(receiving.id)).managementRevision, "Fictional supervision change.");
  await reassign.decide(farhana.userId, pending.id, {
    decision: "APPROVE", replacementId: rafi.id, explanation: "Fictional consultation record.", confirmed: true, consulted: true,
  });
  assert.equal((await caseView(f.staged.id)).displayStatus, "Stale");
  await assert.rejects(() => transfers.execute(admin.id, f.staged.id, true), /stale case/);
  assert.equal(await api.getSupervisedThesis(farhana.userId, receiving.id), null);
  const handoff = await api.getSupervisedThesis(rafi.userId, receiving.id);
  assert.equal(handoff.topicRevisions[0].title, "Fictional topic that survives reassignment");
  assert.equal(handoff.participants[0].id, (await participation(16)).id);
  await transfers.cancel(admin.id, f.staged.id, "Replace approvals after reassignment.");
  const newCase = await prepare(17, 16, 18, [sara.userId]);
  await assert.rejects(() => transfers.decide(farhana.userId, newCase, "APPROVED", "", true), /required supervisor/);
  await assert.rejects(() => transfers.execute(admin.id, newCase, true), /all required/i);
  await transfers.decide(rafi.userId, newCase, "APPROVED", "", true);
  await transfers.execute(admin.id, newCase, true);
  await invariants();
  console.log("PASS C: stale transfer blocked, former supervisor denied, new approvals required and executed.");

  const trio = theses.get(4);
  const holdTransfer = await prepare(4, 14, 5, [sara.userId]);
  const holdReassign = await reassign.open(admin.id, trio.id, (await row(trio.id)).managementRevision, "Fictional unresolved case.");
  const departing = await student(4);
  await prisma.student.update({ where: { id: departing.id }, data: { completedCredits: 0 } });
  const continuity = await workload();
  await withdrawDemoStudent(f, 4, { replacementLeaderId: (await participation(5)).membershipId });
  assert.equal((await participation(5)).membership.role, "LEADER");
  const stale = await caseView(holdTransfer);
  assert.equal(stale.displayStatus, "Stale");
  assert.equal(stale.replacementLeader, null);
  assert.ok(!Object.hasOwn(stale, "sourceMembership"), "Historical case must not report the live member role");
  await assert.rejects(() => transfers.execute(admin.id, holdTransfer, true), /stale case/);
  await assert.rejects(() => reassign.decide(farhana.userId, holdReassign.id, {
    decision: "APPROVE", replacementId: rafi.id, explanation: "Fictional consent.", confirmed: true, consulted: true,
  }), /stale case/);
  assert.equal(await api.getCurrentStudentThesis(departing.userId), null);
  assert.ok(await api.getCurrentStudentThesis((await student(5)).userId));
  assert.deepEqual(await workload(), continuity);
  await invariants();
  console.log("PASS D: ineligible student withdrawal, both cases stale, roster leadership and workload preserved.");

  const sole = theses.get(15);
  const beforeEnd = await workload();
  await assert.rejects(() => withdrawDemoStudent(f, 15), /final participant/);
  await withdrawDemoStudent(f, 15, { confirmEnding: true });
  assert.equal((await row(sole.id)).endReason, "NO_PARTICIPANTS_AFTER_WITHDRAWAL");
  assert.equal((await workload())[rafi.id], beforeEnd[rafi.id] - 1);
  await assert.rejects(() => api.reviseTopic(rafi.userId, sole.id, 0, topicInput), /ongoing thesis/);
  await invariants();
  console.log("PASS E: explicit final withdrawal ends the thesis administratively and frees one place.");

  const repeat = await student(8);
  assert.ok((await api.teamOperations.createTeam(repeat.userId, f.period.id)).ok);
  const reject = await submitDemoProposal(f, repeat, sara, "Fictional rejected proposal");
  const { researchCellId } = await prisma.thesisProposal.findUniqueOrThrow({ where: { id: reject } });
  await api.reviewOperations.start(farhana.userId, { cellId: researchCellId, proposalId: reject, revision: 0 });
  await api.reviewOperations.reject(farhana.userId, { cellId: researchCellId, proposalId: reject, revision: 1 }, {
    confirmed: true, consultation: true, archivedAcknowledged: false, feedback: "Fictional rejection feedback.",
  });
  const abandoned = await submitDemoProposal(f, repeat, sara, "Fictional pre-approval withdrawal");
  await api.proposalOperations.withdraw(repeat.userId, abandoned);
  assert.equal((await api.getOwnWithdrawalHistory(repeat.userId)).history.length, 0);
  await approveDemoProposal(f, await submitDemoProposal(f, repeat, sara, "Fictional first continuing thesis"), sara);
  await withdrawDemoStudent(f, 8, { confirmEnding: true });
  assert.equal((await api.getOwnWithdrawalHistory(repeat.userId)).hold, false);
  await invariants();
  await enrollDemoStudent(f, repeat, sara, "Fictional second continuing thesis");
  const second = await withdrawDemoStudent(f, 8, { confirmEnding: true });
  assert.equal((await api.teamOperations.createTeam(repeat.userId, f.period.id)).code, "CLEARANCE");
  await api.clearWithdrawalRestriction(admin.id, repeat.id, second, "Fictional clearance after review.");
  await prisma.student.update({ where: { id: repeat.id }, data: { completedCredits: 0 } });
  assert.equal((await api.teamOperations.createTeam(repeat.userId, f.period.id)).code, "INELIGIBLE");
  await prisma.student.update({ where: { id: repeat.id }, data: { completedCredits: repeat.completedCredits } });
  await prisma.user.update({ where: { id: repeat.userId }, data: { isActive: false } });
  assert.equal((await api.teamOperations.createTeam(repeat.userId, f.period.id)).code, "FORBIDDEN");
  await prisma.user.update({ where: { id: repeat.userId }, data: { isActive: true } });
  await enrollDemoStudent(f, repeat, sara, "Fictional third continuing thesis");
  await withdrawDemoStudent(f, 8, { confirmEnding: true });
  assert.equal((await api.teamOperations.createTeam(repeat.userId, f.period.id)).code, "CLEARANCE");
  assert.equal((await api.getOwnWithdrawalHistory(repeat.userId)).history.length, 3);
  await invariants();
  assert.equal(db.pragma("integrity_check", { simple: true }), "ok");
  console.log("PASS F: three genuine admissions and withdrawals, exact clearance and unchanged account and eligibility rules.");
} finally { await prisma.$disconnect(); db.close(); }
