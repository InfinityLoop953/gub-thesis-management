import "server-only";

import type { Prisma } from "@/generated/prisma/client";

export const interventionMessage = "Administrator clearance is required before this student can enter new thesis participation.";
export const rosterInterventionMessage = "A participant needs Administrator clearance before this team can proceed.";

export const qualifyingWithdrawal = { endReason: "WITHDRAWN", endedAt: { not: null } } as const;
export const withdrawalOrder = [{ endedAt: "desc" }, { id: "desc" }] satisfies Prisma.ContinuingThesisParticipantOrderByWithRelationInput[];
export const latestWithdrawal = {
  where: qualifyingWithdrawal, orderBy: withdrawalOrder, take: 2,
  select: { id: true, endedAt: true, clearance: { select: { id: true, studentId: true, clearedAt: true } } },
} satisfies Prisma.Student$continuingParticipationArgs;

type Withdrawal = Prisma.ContinuingThesisParticipantGetPayload<{ select: typeof latestWithdrawal.select }>;
export function withdrawalHold(studentId: string, intervals: Withdrawal[]) {
  const latest = intervals[0];
  if (intervals.length < 2 || !latest?.endedAt) return null;
  if (latest.clearance?.studentId === studentId && latest.clearance.clearedAt >= latest.endedAt) return null;
  return latest.id;
}

export async function hasWithdrawalRestriction(tx: Prisma.TransactionClient, studentIds: string[]) {
  const students = await tx.student.findMany({
    where: { id: { in: studentIds }, continuingParticipation: { some: qualifyingWithdrawal } },
    select: { id: true, continuingParticipation: latestWithdrawal },
  });
  return students.some(student => Boolean(withdrawalHold(student.id, student.continuingParticipation)));
}
