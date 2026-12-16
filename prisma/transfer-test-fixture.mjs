import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { pathToFileURL } from "node:url";
import { buildReviewTest, createReviewFixture } from "./review-test-fixture.mjs";

export const transferDemoAdmin = "transfer-admin@example.test";

export async function createTransferFixture(baseline = "prisma/k3-fresh.db", password) {
  const fixture = await createReviewFixture(baseline, password);
  process.env.DATABASE_URL = fixture.env.DATABASE_URL;
  const bundle = await buildReviewTest(fixture.tag);
  const api = await import(pathToFileURL(bundle).href);
  const { prisma } = api;
  try {
    const admin = await prisma.user.create({ data: {
      name: "Demo Transfer Administrator", email: transferDemoAdmin, role: "ADMIN",
      passwordHash: await bcrypt.hash(fixture.password, 12),
    } });
    const faculty = async alias => prisma.faculty.findFirstOrThrow({ where: { user: { email: `${alias}@gub-thesis.test` } } });
    const [farhana, kamal, rafi, sara] = await Promise.all(["farhana.islam", "kamal.uddin", "rafi.qadir", "sara.noor"].map(faculty));
    const assignments = [[2, farhana, kamal], [4, farhana, sara], [14, farhana, sara], [15, rafi, rafi], [16, farhana, farhana]];
    const theses = new Map();
    for (const [n, head, supervisor] of assignments) {
      let p = await prisma.thesisProposal.findFirstOrThrow({ where: { title: `Demo review proposal ${n}` } });
      const target = () => ({ cellId: p.researchCellId, proposalId: p.id, revision: p.reviewRevision });
      await api.reviewOperations.start(head.userId, target());
      p = await prisma.thesisProposal.findUniqueOrThrow({ where: { id: p.id } });
      await api.reviewOperations.approve(head.userId, target(), {
        supervisorId: supervisor.id, confirmed: true, consultation: true, selfConsultation: supervisor.id === head.id,
        alternativeReason: "Fictional supervisor and team agreement.", alternativeAgreed: true, archivedAcknowledged: false, feedback: "",
      });
      theses.set(n, await prisma.continuingThesis.findUniqueOrThrow({ where: { proposalId: p.id } }));
    }
    assert.equal(await prisma.continuingThesis.count(), assignments.length);
    fixture.db.pragma("journal_mode = WAL");
    const student = n => prisma.student.findFirstOrThrow({ where: { user: { email: `proposal${n}@gub-thesis.test` } } });
    const participation = async n => prisma.continuingThesisParticipant.findFirstOrThrow({
      where: { studentId: (await student(n)).id, endedAt: null }, include: { membership: true },
    });
    const plan = async (from, to, n, replacement) => ({
      sourceThesisId: theses.get(from).id, destinationThesisId: theses.get(to).id,
      sourceParticipationId: (await participation(n)).id,
      replacementLeaderId: replacement ? (await participation(replacement)).membershipId : null,
    });
    return { ...fixture, bundle, api, prisma, admin, farhana, kamal, rafi, sara, theses, student, participation, plan };
  } catch (error) {
    fixture.db.close();
    await prisma.$disconnect();
    throw error;
  }
}
