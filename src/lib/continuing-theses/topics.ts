import "server-only";

import { prisma } from "@/lib/prisma";
import { academicText, claimAcademicWrite, requireAcademic } from "./academic-write";

export async function reviseTopic(userId: string, thesisId: string, expectedRevision: number, input: {
  title: string; description: string; reason: string; confirmed: boolean;
}) {
  requireAcademic(Number.isSafeInteger(expectedRevision) && expectedRevision >= 0, "Reload the current topic before submitting.");
  requireAcademic(input.confirmed, "Confirm that the topic change was agreed offline.");
  const title = academicText(input.title, "a title", 160, 5);
  const description = academicText(input.description, "a description", 5000);
  const reason = academicText(input.reason, "a reason", 2000);
  return prisma.$transaction(async tx => {
    await claimAcademicWrite(tx, userId, "FACULTY");
    const thesis = await tx.continuingThesis.findFirst({
      where: { id: thesisId, endedAt: null, supervisor: { userId } },
      select: {
        supervisorId: true, supervisor: { select: { user: { select: { name: true } } } },
        topicRevisions: { orderBy: { revision: "desc" }, take: 1, select: { revision: true } },
      },
    });
    requireAcademic(thesis, "Only the current supervisor of an ongoing thesis can revise its topic.");
    requireAcademic((thesis.topicRevisions[0]?.revision ?? 0) === expectedRevision, "The topic changed. Reload and review the latest revision.");
    return tx.thesisTopicRevision.create({
      data: { thesisId, revision: expectedRevision + 1, title, description, reason,
        supervisorId: thesis.supervisorId, supervisorName: thesis.supervisor.user.name },
      select: { id: true },
    });
  }, { timeout: 10000 });
}
