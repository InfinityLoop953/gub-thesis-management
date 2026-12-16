import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { createTransferFixture, transferDemoAdmin } from "./transfer-test-fixture.mjs";

export const topicInput = {
  title: "Fictional supervised research revision", description: "A fictional research description for acceptance testing.",
  reason: "The demonstration team discussed and narrowed the scope.", confirmed: true,
};
export const withdrawalInput = {
  reason: "Fictional consultation and individual withdrawal.", confirmed: true, consulted: true,
  confirmEnding: false, replacementLeaderId: null,
};

export async function approveDemoProposal(f, id, supervisor, head = f.farhana) {
  const p = await f.prisma.thesisProposal.findUniqueOrThrow({ where: { id } });
  const target = { cellId: p.researchCellId, proposalId: p.id, revision: p.reviewRevision };
  await f.api.reviewOperations.start(head.userId, target);
  await f.api.reviewOperations.approve(head.userId, { ...target, revision: target.revision + 1 }, {
    supervisorId: supervisor.id, confirmed: true, consultation: true, archivedAcknowledged: false,
    feedback: "", alternativeReason: "Fictional agreement with the team and supervisor.", alternativeAgreed: true,
    selfConsultation: head.id === supervisor.id,
  });
  return f.prisma.continuingThesis.findUniqueOrThrow({ where: { proposalId: id } });
}

export async function submitDemoProposal(f, student, supervisor, title) {
  const preview = await f.api.proposalOperations.preview(student.userId);
  assert.equal(preview.code, null);
  const cell = await f.prisma.researchCell.findUniqueOrThrow({ where: { code: "DEMO-PROPOSALS" } });
  const proposal = await f.api.proposalOperations.submit(student.userId, preview.revision, {
    title, problemStatement: "Fictional study question.", motivation: "Fictional motivation.",
    researchCellId: cell.id, preferredFacultyId: supervisor.id,
  });
  return proposal.id;
}

export async function enrollDemoStudent(f, student, supervisor, title) {
  assert.ok((await f.api.teamOperations.createTeam(student.userId, f.period.id)).ok);
  return approveDemoProposal(f, await submitDemoProposal(f, student, supervisor, title), supervisor);
}

export async function withdrawDemoStudent(f, n, extra) {
  const active = await f.participation(n);
  const thesis = await f.prisma.continuingThesis.findUniqueOrThrow({ where: { id: active.thesisId } });
  await f.api.recordThesisWithdrawal(f.admin.id, { thesisId: thesis.id, participationId: active.id, revision: thesis.managementRevision },
    { ...withdrawalInput, ...extra });
  return active.id;
}

export async function createSupervisionDemo(baseline = "prisma/k4-fresh.db", password) {
  assert.match(baseline, /^prisma\/(?:k4-fresh|k6-seed-[a-f0-9-]{36})\.db$/i, "Use a seeded isolated 14-migration baseline.");
  const f = await createTransferFixture(baseline, password);
  try {
    const { prisma, api, admin, sara, rafi, farhana } = f;
    const migrationCount = f.db.prepare("SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL").pluck().get();
    assert.equal(migrationCount, 14);
    f.period = await prisma.academicPeriod.findFirstOrThrow({ where: { status: "CURRENT" } });
    const plusDays = days => new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    await prisma.academicPeriod.update({ where: { id: f.period.id }, data: {
      teamFormationClosesAt: plusDays(15), teamReorganizationDeadlineAt: plusDays(16), proposalSubmissionClosesAt: plusDays(14),
    } });
    for (const [n, faculty] of [[12, sara], [13, rafi]]) {
      const p = await prisma.thesisProposal.findFirstOrThrow({ where: { title: `Demo review proposal ${n}` } });
      f.theses.set(n, await approveDemoProposal(f, p.id, faculty));
    }

    const hash = await bcrypt.hash(f.password, 12);
    for (const n of [17, 18]) {
      await prisma.user.create({ data: {
        name: `Demo Transfer Student ${n}`, email: `proposal${n}@gub-thesis.test`, passwordHash: hash, role: "STUDENT", studentApprovedAt: new Date(),
        student: { create: { studentCode: `K6-TRANSFER-${n}`, department: "Computer Science and Engineering", completedCredits: 120, cgpa: 3.5 } },
      } });
    }
    const lead = await f.student(17), member = await f.student(18);
    const created = await api.teamOperations.createTeam(lead.userId, f.period.id);
    assert.ok(created.ok);
    await prisma.thesisGroup.update({ where: { id: created.value.id }, data: { name: "Demo Reassignment Source" } });
    const invite = await api.teamOperations.sendInvitation(lead.userId, created.value.id, member.studentCode);
    assert.ok(invite.ok);
    assert.ok((await api.teamOperations.acceptInvitation(member.userId, invite.value.id)).ok);
    const pair = await submitDemoProposal(f, lead, sara, "Demo reassignment source proposal");
    f.theses.set(17, await approveDemoProposal(f, pair, sara));
    const staged = await api.transferOperations.create(admin.id, await f.plan(17, 16, 18), "Fictional reassignment and stale approval scenario.");
    for (const supervisor of [sara, farhana]) await api.transferOperations.decide(supervisor.userId, staged.id, "APPROVED", "", true);

    const restricted = await f.student(13);
    await withdrawDemoStudent(f, 13, { confirmEnding: true });
    await enrollDemoStudent(f, restricted, rafi, "Demo second continuing thesis for Student 13");
    await withdrawDemoStudent(f, 13, { confirmEnding: true });
    assert.equal((await api.getOwnWithdrawalHistory(restricted.userId)).hold, true);
    return { ...f, staged };
  } catch (error) {
    await f.prisma.$disconnect();
    f.db.close();
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const password = process.env.SEED_USER_PASSWORD;
  assert.ok(password, "Supply a disposable SEED_USER_PASSWORD from a masked prompt.");
  const f = await createSupervisionDemo(process.argv[2], password);
  try {
    console.log(JSON.stringify({ database: f.target, administrator: transferDemoAdmin, readyTransferCase: f.staged.id }));
  } finally { await f.prisma.$disconnect(); f.db.close(); }
}
