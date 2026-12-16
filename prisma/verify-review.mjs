import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildReviewTest, createReviewFixture } from "./review-test-fixture.mjs";

const script = fileURLToPath(import.meta.url);
const agreed = { feedback: "", confirmed: true, consultation: true, archivedAcknowledged: false };
const choice = (supervisorId, extras = {}) => ({
  ...agreed, supervisorId, alternativeReason: "", alternativeAgreed: false, selfConsultation: false, ...extras,
});
const alternative = { alternativeReason: "The team and supervisor agreed on the research fit.", alternativeAgreed: true };

async function worker(bundle, argument) {
  const api = await import(pathToFileURL(bundle).href);
  const job = JSON.parse(argument);
  try {
    const go = once(process, "message");
    process.send("ready");
    await go;
    if (job.kind === "approve") await api.reviewOperations.approve(job.user, job.target, job.decision);
    if (job.kind === "withdraw") await api.proposalOperations.withdraw(job.user, job.proposalId);
    if (job.kind === "create-team") {
      const result = await api.teamOperations.createTeam(job.user, job.periodId);
      if (!result.ok) throw Object.assign(new Error("Team creation refused"), { code: result.code });
    }
    if (job.kind === "limit") await api.prisma.faculty.update({ where: { id: job.facultyId }, data: { revisedTeamLimit: 0 } });
    if (job.kind === "replace") await api.prisma.$transaction([
      api.prisma.researchCellFaculty.updateMany({ where: { researchCellId: job.cellId, isHead: true }, data: { isHead: false } }),
      api.prisma.researchCellFaculty.update({ where: { researchCellId_facultyId: { researchCellId: job.cellId, facultyId: job.facultyId } }, data: { isHead: true } }),
    ]);
    process.send({ ok: true });
  } catch (error) {
    process.send({ ok: false, reason: error.code ?? error.message });
  } finally {
    await api.prisma.$disconnect();
    process.disconnect();
  }
}

async function race(bundle, jobs) {
  const children = jobs.map(job => fork(script, ["--worker", bundle, JSON.stringify(job)], { stdio: ["ignore", "inherit", "inherit", "ipc"] }));
  const listen = child => Promise.race([
    once(child, "message").then(([value]) => value),
    once(child, "exit").then(([code]) => { throw new Error(`Review worker exited (${code})`); }),
  ]);
  try {
    assert.deepEqual(await Promise.all(children.map(listen)), jobs.map(() => "ready"));
    const pending = Promise.all(children.map(listen));
    children.forEach(child => child.send("go"));
    return await pending;
  } finally {
    children.forEach(child => { if (child.connected) child.disconnect(); });
  }
}

async function verify(baseline) {
  const { db, env, tag } = await createReviewFixture(baseline);
  process.env.DATABASE_URL = env.DATABASE_URL;
  db.pragma("journal_mode = WAL");
  const bundle = await buildReviewTest(tag);
  const api = await import(pathToFileURL(bundle).href);
  const { prisma, reviewOperations: review } = api;
  const actor = async email => prisma.faculty.findFirstOrThrow({ where: { user: { email: `${email}@gub-thesis.test` } } });
  const student = email => prisma.student.findFirstOrThrow({ where: { user: { email: `proposal${email}@gub-thesis.test` } } });
  const proposal = n => prisma.thesisProposal.findFirstOrThrow({ where: { title: `Demo review proposal ${n}` } });
  const target = row => ({ cellId: row.researchCellId, proposalId: row.id, revision: row.reviewRevision });
  const start = async (n, user) => {
    await review.start(user, target(await proposal(n)));
    return target(await proposal(n));
  };
  const count = () => prisma.continuingThesis.count();
  const pass = message => console.log("PASS " + message);
  try {
    const [farhana, kamal, rafi, sara] = await Promise.all(["farhana.islam", "kamal.uddin", "rafi.qadir", "sara.noor"].map(actor));
    const head = farhana.userId;
    const first = await proposal(1);
    const main = first.researchCellId;
    assert.equal((await api.listReviewCells(head)).length, 2);
    assert.deepEqual(await api.listReviewCells(sara.userId), []);
    assert.equal(await api.getReviewDetail(rafi.userId, main, first.id), null);
    assert.equal(await api.getReviewDetail(sara.userId, main, first.id), null);
    const detail = await api.getReviewDetail(head, main, first.id);
    assert.equal((await proposal(1)).status, "SUBMITTED");
    assert.doesNotMatch(JSON.stringify(detail), /proposal1@gub-thesis|"(?:cgpa|completedCredits|phone|email)"/i);
    await assert.rejects(() => review.start(rafi.userId, target(first)), /authority/);
    await assert.rejects(() => review.approve(head, target(first), choice(farhana.id)), /changed/);
    pass("multiple Head appointments, scoped reads, role denial, snapshot privacy and explicit review initiation");

    const startOne = await start(1, head);
    await assert.rejects(() => review.start(head, target(first)), /changed/);
    await assert.rejects(() => review.approve(head, startOne, choice(farhana.id)), /another relevant faculty/);
    await assert.rejects(() => review.approve(head, startOne, choice(farhana.id, { consultation: false })), /consultation/);
    await review.approve(head, startOne, choice(farhana.id, { selfConsultation: true }));
    const self = await proposal(1);
    assert.equal(self.status, "APPROVED");
    assert.ok(self.selfConsultationConfirmed);
    assert.equal((await api.listSupervision(head)).length, 1);
    await assert.rejects(async () => api.proposalOperations.withdraw((await student(1)).userId, self.id), { code: "WITHDRAW" });
    const membership = await prisma.groupMember.findFirstOrThrow({ where: { groupId: self.teamId } });
    assert.equal((await api.teamOperations.dissolveSoloTeam((await student(1)).userId, membership.groupId)).code, "LOCKED");
    assert.equal(await prisma.thesisProposalParticipant.count({ where: { proposalId: self.id, releasedAt: null } }), 0);
    const allocated = await prisma.continuingThesis.findUniqueOrThrow({
      where: { proposalId: self.id }, include: { participants: true },
    });
    assert.equal(allocated.initialSupervisorId, farhana.id);
    assert.equal(allocated.initialSupervisorName, allocated.supervisorName);
    assert.equal(allocated.participants.length, 1);
    assert.equal(allocated.participants[0].membershipId, membership.id);
    assert.deepEqual(allocated.participants[0].startedAt, allocated.allocatedAt);
    assert.equal((await prisma.thesisGroup.findUniqueOrThrow({ where: { id: self.teamId } })).allocatedFacultyId, null);
    pass("preferred Head self-allocation, required consultation, continuing participation and legacy fields preserved");

    const [pair, trio] = [await start(2, head), await start(4, head)];
    const approvals = await race(bundle, [pair, trio].map(target => ({ kind: "approve", user: head, target, decision: choice(kamal.id) })));
    assert.equal(approvals.filter(item => item.ok).length, 1);
    console.log(`Last-place race: ${approvals[0].ok ? "pair" : "trio"} won the only place.`);
    const loser = approvals[0].ok ? trio : pair;
    await assert.rejects(() => review.approve(head, loser, choice(kamal.id)), /capacity/);
    await assert.rejects(() => review.approve(head, loser, choice(farhana.id, alternative)), /cannot appoint themselves/);
    await assert.rejects(() => review.approve(head, loser, choice(sara.id)), /student-visible reason/);
    await prisma.user.update({ where: { id: sara.userId }, data: { isActive: false } });
    await assert.rejects(() => review.approve(head, loser, choice(sara.id, alternative)), /active supervisor/);
    await prisma.user.update({ where: { id: sara.userId }, data: { isActive: true } });
    await prisma.researchCellFaculty.delete({ where: { researchCellId_facultyId: { researchCellId: main, facultyId: sara.id } } });
    await assert.rejects(() => review.approve(head, loser, choice(sara.id, alternative)), /affiliated/);
    await prisma.researchCellFaculty.create({ data: { researchCellId: main, facultyId: sara.id } });
    await review.approve(head, loser, choice(sara.id, alternative));
    assert.equal(await count(), 3);
    await assert.rejects(() => review.approve(head, loser, choice(sara.id, alternative)), /changed/);
    assert.equal((await api.listSupervision(sara.userId)).length, 1);
    assert.deepEqual(await api.listReviewCells(sara.userId), []);
    pass("independent-process last-place race (one winner), unavailable supervisors, alternative agreement and duplicate decision protection");

    const reject = await start(12, head);
    const p12 = await student(12);
    await prisma.student.update({ where: { id: p12.id }, data: { cgpa: null } });
    await assert.rejects(() => review.approve(head, reject, choice(sara.id, alternative)), /current global/);
    await prisma.user.update({ where: { id: p12.userId }, data: { isActive: false } });
    await assert.rejects(() => review.approve(head, reject, choice(sara.id, alternative)), /active, approved/);
    await assert.rejects(() => review.reject(head, reject, agreed), /feedback/);
    await assert.rejects(() => review.reject(head, reject, { ...agreed, feedback: "Improve methods", consultation: false }), /consultation/);
    await review.reject(head, reject, { ...agreed, feedback: "  Explain the method.  " });
    assert.equal((await proposal(12)).decisionFeedback, "Explain the method.");
    assert.equal(await prisma.thesisProposalParticipant.count({ where: { proposalId: reject.proposalId, releasedAt: null } }), 0);
    await prisma.student.update({ where: { id: p12.id }, data: { cgpa: 3.5 } });
    await prisma.user.update({ where: { id: p12.userId }, data: { isActive: true } });
    const next = await api.proposalOperations.preview(p12.userId);
    const renewed = await api.proposalOperations.submit(p12.userId, next.revision, {
      title: "Revised fictional approach", problemStatement: "Revised statement", motivation: "Motivation",
      researchCellId: main, preferredFacultyId: kamal.id,
    });
    assert.notEqual(renewed.id, reject.proposalId);
    assert.equal((await api.getProposal(p12.userId, reject.proposalId)).decisionFeedback, "Explain the method.");
    pass("current account and eligibility checks, mandatory rejection feedback, atomic release and preserved reapplication history");

    const thirteen = await start(13, head);
    const results = await race(bundle, [
      { kind: "approve", user: head, target: thirteen, decision: choice(sara.id, alternative) },
      { kind: "withdraw", user: (await student(13)).userId, proposalId: thirteen.proposalId },
    ]);
    assert.equal(results.filter(item => item.ok).length, 1);
    const final = await proposal(13);
    assert.equal(final.status, results[0].ok ? "APPROVED" : "WITHDRAWN");
    console.log(`Withdrawal race: ${final.status}; competing terminal transition refused.`);
    assert.equal(await prisma.continuingThesis.count({ where: { proposalId: final.id } }), results[0].ok ? 1 : 0);
    assert.equal(await prisma.thesisProposalParticipant.count({ where: { proposalId: final.id, releasedAt: null } }), 0);
    assert.ok(final.reviewStartedAt);
    pass("independent-process withdrawal vs approval (one winner) with review history and matching records");

    const fault = await start(14, head);
    db.exec("CREATE TRIGGER fail_review_allocation BEFORE INSERT ON ContinuingThesisParticipant BEGIN SELECT RAISE(ABORT, 'forced late failure'); END");
    await assert.rejects(() => review.approve(head, fault, choice(farhana.id, { selfConsultation: true })));
    const rolledBack = await proposal(14);
    assert.equal(rolledBack.status, "UNDER_REVIEW");
    assert.equal(rolledBack.reviewRevision, fault.revision);
    assert.equal(rolledBack.decidedAt, null);
    assert.equal(await prisma.continuingThesis.count({ where: { proposalId: fault.proposalId } }), 0);
    assert.equal(await prisma.thesisProposalParticipant.count({ where: { proposalId: fault.proposalId, releasedAt: null } }), 1);
    db.exec("DROP TRIGGER fail_review_allocation");
    const concurrentApproval = {
      kind: "approve", user: head, target: fault, decision: choice(farhana.id, { selfConsultation: true }),
    };
    const faultRace = await race(bundle, [concurrentApproval, concurrentApproval, {
      kind: "create-team", user: (await student(14)).userId, periodId: rolledBack.academicPeriodId,
    }]);
    assert.equal(faultRace.filter(item => item.ok).length, 1);
    assert.equal(faultRace[2].reason, "ALREADY_MEMBER");
    assert.equal(await prisma.continuingThesisParticipant.count({ where: { thesis: { proposalId: fault.proposalId }, endedAt: null } }), 1);
    assert.equal(await prisma.thesisProposalParticipant.count({ where: { proposalId: fault.proposalId, releasedAt: null } }), 0);
    pass("late participation failure rolls back approval and claims; concurrent approvals and team creation leave exactly one assignment");

    const fifteen = await proposal(15);
    await prisma.academicPeriod.update({ where: { id: fifteen.academicPeriodId }, data: { status: "ARCHIVED" } });
    const archived = await start(15, rafi.userId);
    await assert.rejects(() => review.approve(rafi.userId, archived, choice(rafi.id, { selfConsultation: true })), /archived/);
    await review.approve(rafi.userId, archived, choice(rafi.id, { selfConsultation: true, archivedAcknowledged: true }));
    assert.equal((await proposal(15)).academicPeriodId, fifteen.academicPeriodId);
    const legacy = await prisma.thesisGroup.findFirstOrThrow({ where: { academicPeriodId: null } });
    const occupied = await prisma.continuingThesis.findUniqueOrThrow({ where: { proposalId: self.id } });
    await prisma.thesisGroup.updateMany({ where: { id: { in: [legacy.id, occupied.teamId] } },
      data: { allocationStatus: "ALLOCATED", allocatedFacultyId: farhana.id, allocatedAt: new Date() } });
    const workload = (await api.supervisionWorkloads(prisma, [farhana.id])).get(farhana.id);
    assert.equal(workload.teams.size, 3);
    assert.equal(workload.needsReconciliation, false);
    assert.equal(api.toFacultyRules(await prisma.faculty.findUniqueOrThrow({ where: { id: farhana.id }, select: api.facultyRulesSelect })).acceptedCount, 0);
    await prisma.faculty.update({ where: { id: farhana.id }, data: { revisedTeamLimit: 1 } });
    assert.equal((await api.listSupervision(head)).length, 2);
    pass("archived approval with acknowledgment, previous-period workload, legacy final allocation deduplication and lowered limit preservation");

    await prisma.faculty.update({ where: { id: farhana.id }, data: { revisedTeamLimit: null } });
    await review.start(head, target(await prisma.thesisProposal.findUniqueOrThrow({ where: { id: renewed.id } })));
    const limitTarget = target(await prisma.thesisProposal.findUniqueOrThrow({ where: { id: renewed.id } }));
    const finalTarget = await start(16, head);
    const replacement = await race(bundle, [
      { kind: "approve", user: head, target: finalTarget, decision: choice(farhana.id, { selfConsultation: true, archivedAcknowledged: true }) },
      { kind: "replace", cellId: main, facultyId: sara.id },
    ]);
    assert.ok(replacement[1].ok);
    assert.equal((await proposal(16)).status, replacement[0].ok ? "APPROVED" : "UNDER_REVIEW");
    assert.equal(await prisma.continuingThesis.count({ where: { proposalId: finalTarget.proposalId } }), Number(replacement[0].ok));
    assert.equal(await api.getReviewDetail(head, main, finalTarget.proposalId), null);
    assert.equal((await api.getReviewDetail(sara.userId, main, finalTarget.proposalId)).reviewStartedByName, "Dr. Farhana Islam");
    await prisma.user.update({ where: { id: sara.userId }, data: { isActive: false } });
    assert.equal(await api.getReviewDetail(sara.userId, main, finalTarget.proposalId), null);
    await prisma.user.update({ where: { id: sara.userId }, data: { isActive: true } });
    await prisma.researchCell.update({ where: { id: main }, data: { isActive: false } });
    assert.equal(await api.getReviewDetail(sara.userId, main, finalTarget.proposalId), null);
    await prisma.researchCell.update({ where: { id: main }, data: { isActive: true } });
    const limitRace = await race(bundle, [
      { kind: "approve", user: sara.userId, target: limitTarget, decision: choice(farhana.id, { ...alternative, archivedAcknowledged: true }) },
      { kind: "limit", facultyId: farhana.id },
    ]);
    assert.ok(limitRace[1].ok);
    const revised = await prisma.thesisProposal.findUniqueOrThrow({ where: { id: renewed.id } });
    assert.equal(revised.status, limitRace[0].ok ? "APPROVED" : "UNDER_REVIEW");
    assert.equal(await prisma.continuingThesis.count({ where: { proposalId: revised.id } }), Number(limitRace[0].ok));
    if (!limitRace[0].ok) {
      await assert.rejects(() => review.approve(sara.userId, limitTarget, choice(farhana.id, { ...alternative, archivedAcknowledged: true })), /capacity/);
      await review.reject(sara.userId, limitTarget, { ...agreed, archivedAcknowledged: true, feedback: "Seek a different supervision arrangement." });
    }
    const resolved = await prisma.thesisProposal.findUniqueOrThrow({ where: { id: revised.id } });
    assert.equal(resolved.decidedById, sara.id);
    assert.equal(resolved.reviewStartedById, farhana.id);
    console.log(`Race order: Head change ${replacement[0].ok ? "after approval" : "blocked approval"}; limit change ${limitRace[0].ok ? "after approval" : "blocked approval"}.`);
    pass("concurrent Head replacement and limit update, deactivation and historical attribution");

    const pairProposal = await proposal(2);
    const member = await student(3);
    const periodId = pairProposal.academicPeriodId;
    await prisma.academicPeriod.update({ where: { id: periodId }, data: { status: "CURRENT" } });
    const active = await prisma.continuingThesisParticipant.findFirstOrThrow({
      where: { studentId: member.id, thesis: { proposalId: pairProposal.id }, endedAt: null },
    });
    const oldView = await api.getCurrentStudentThesis(member.userId);
    assert.equal(oldView.title, pairProposal.title);
    const inviteLeader = await student(8);
    const targetTeam = await api.teamOperations.createTeam(inviteLeader.userId, periodId);
    assert.ok(targetTeam.ok);

    // Simulate an inconsistent imported roster to prove that the academic claim is authoritative.
    const now = new Date();
    await prisma.groupMember.update({ where: { id: active.membershipId }, data: { status: "LEFT", leftAt: now } });
    assert.equal((await api.teamOperations.createTeam(member.userId, periodId)).code, "LOCKED");
    assert.equal((await api.teamOperations.sendInvitation(inviteLeader.userId, targetTeam.value.id, member.studentCode)).code, "UNAVAILABLE");
    const invitation = await prisma.teamInvitation.create({
      data: { groupId: targetTeam.value.id, inviterId: inviteLeader.id, recipientId: member.id },
    });
    assert.equal((await api.teamOperations.acceptInvitation(member.userId, invitation.id)).code, "LOCKED");

    const conflicting = (name, academicPeriodId) => prisma.thesisGroup.create({
      data: { name, academicPeriodId, members: { create: { studentId: member.id, role: "LEADER" } } },
      include: { members: true },
    });
    const managed = await conflicting("Controlled conflicting managed roster", periodId);
    const blocked = await api.proposalOperations.preview(member.userId);
    assert.equal(blocked.code, "CONFLICT");
    const input = { title: "New fictional study", problemStatement: "Fictional question", motivation: "Fictional motivation",
      researchCellId: main, preferredFacultyId: sara.id };
    await assert.rejects(() => api.proposalOperations.submit(member.userId, blocked.revision, input), { code: "CONFLICT" });
    await prisma.groupMember.update({ where: { id: managed.members[0].id }, data: { status: "LEFT", leftAt: new Date() } });
    const legacyTeam = await conflicting("Controlled conflicting legacy roster", null);
    const legacyResult = await api.submitSupervisorApplication(member.userId, sara.id, {
      researchInterests: "Fictional interests", groupSkills: "Fictional skills", motivation: "Fictional motivation", proposedTopic: null,
    });
    assert.equal(legacyResult.code, "NOT_ELIGIBLE");
    assert.ok(legacyResult.reasons.some(reason => reason.includes("continuing thesis")));
    await prisma.groupMember.update({ where: { id: legacyTeam.members[0].id }, data: { status: "LEFT", leftAt: new Date() } });

    await prisma.continuingThesisParticipant.update({ where: { id: active.id }, data: { endedAt: now, endReason: "WITHDRAWN" } });
    assert.equal(await api.getCurrentStudentThesis(member.userId), null);
    assert.equal((await api.getProposal(member.userId, pairProposal.id)).status, "APPROVED");
    const newTeam = await api.teamOperations.createTeam(member.userId, periodId);
    assert.ok(newTeam.ok);
    const allowed = await api.proposalOperations.preview(member.userId);
    assert.equal(allowed.code, null);
    assert.ok(await api.proposalOperations.submit(member.userId, allowed.revision, input));
    assert.equal(db.pragma("integrity_check", { simple: true }), "ok");
    assert.deepEqual(db.pragma("foreign_key_check"), []);
    pass("authoritative guards for team entry and both proposal paths; historical approval permits a later attempt");
    console.log("9 review backend scenario groups passed.");
  } finally { db.close(); await prisma.$disconnect(); }
}

if (process.argv[2] === "--worker") await worker(process.argv[3], process.argv[4]);
else await verify(process.argv[2] ?? "prisma/k2-final-fresh.db");
