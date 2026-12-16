import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { reviewScope } from "@/lib/review/operations";
import { qualifyingWithdrawal, withdrawalHold, withdrawalOrder } from "@/lib/withdrawal-restrictions";
import { listReplacementSupervisors } from "./reassignment";

const reassignmentSummary = {
  id: true, status: true, initiatedAt: true, outgoingSupervisorId: true, outgoingSupervisorName: true, expectedRevision: true,
  replacementSupervisorName: true,
  thesis: { select: {
    id: true, title: true, endedAt: true, managementRevision: true, supervisorId: true, supervisorName: true,
    team: { select: { name: true } },
    proposal: { select: { researchCellId: true, researchCellName: true, semester: true, academicYear: true } },
  } },
} satisfies Prisma.SupervisorReassignmentCaseSelect;
type Reassignment = Prisma.SupervisorReassignmentCaseGetPayload<{ select: typeof reassignmentSummary }>;
type Viewer = { role: "ADMIN" | "FACULTY"; id: string };

export function reassignmentStatus(row: Reassignment) {
  if (row.status !== "PENDING") return { EXECUTED: "Executed", CANCELLED: "Cancelled", REJECTED: "Rejected" }[row.status];
  return row.thesis.endedAt || row.thesis.supervisorId !== row.outgoingSupervisorId ||
    row.thesis.managementRevision !== row.expectedRevision ? "Stale" : "Pending";
}

function caseScope(viewer: Viewer): Prisma.SupervisorReassignmentCaseWhereInput {
  return viewer.role === "FACULTY" ? { thesis: { proposal: { researchCell: reviewScope(viewer.id) } } } : {};
}

export function listReassignments(viewer: Viewer, thesisId?: string) {
  return prisma.supervisorReassignmentCase.findMany({
    where: { ...caseScope(viewer), thesisId }, select: reassignmentSummary, orderBy: [{ initiatedAt: "desc" }, { id: "asc" }],
  });
}

export function getReassignment(caseId: string, viewer: Viewer) {
  return prisma.$transaction(async tx => {
    const row = await tx.supervisorReassignmentCase.findFirst({
      where: { id: caseId, ...caseScope(viewer) },
      select: {
        ...reassignmentSummary, reason: true, decidedAt: true, decidedByName: true, explanation: true,
        cancelledAt: true, cancellationReason: true,
        cancelledBy: { select: { name: true } }, initiatedBy: { select: { name: true } },
      },
    });
    if (!row) return null;
    const status = reassignmentStatus(row);
    const head = viewer.role === "FACULTY" && status === "Pending"
      ? await tx.faculty.findUnique({ where: { userId: viewer.id }, select: { id: true } }) : null;
    const replacements = head
      ? await listReplacementSupervisors(tx, row.thesis.proposal.researchCellId, head.id, row.thesis.supervisorId) : [];
    return { row, status, replacements };
  });
}

const withdrawalHistory = {
  where: qualifyingWithdrawal, orderBy: withdrawalOrder,
  select: {
    id: true, endedAt: true,
    thesis: { select: { title: true, endReason: true, endedAt: true, team: { select: { name: true } } } },
    withdrawal: { select: { reason: true, consultationConfirmed: true, administrator: { select: { name: true } } } },
    clearance: { select: { id: true, studentId: true, clearedAt: true, reason: true, administrator: { select: { name: true } } } },
  },
} satisfies Prisma.Student$continuingParticipationArgs;

export async function listWithdrawalInterventions(studentCode: string) {
  const students = await prisma.student.findMany({
    where: { continuingParticipation: { some: qualifyingWithdrawal }, studentCode: studentCode ? { contains: studentCode } : undefined },
    select: { id: true, studentCode: true, user: { select: { name: true } }, continuingParticipation: withdrawalHistory },
    orderBy: { studentCode: "asc" },
  });
  return students.map(student => ({ ...student, hold: withdrawalHold(student.id, student.continuingParticipation) }));
}

export async function getOwnWithdrawalHistory(userId: string) {
  const student = await prisma.student.findUnique({
    where: { userId }, select: { id: true, continuingParticipation: withdrawalHistory },
  });
  if (!student) return { hold: false, history: [] };
  return {
    hold: Boolean(withdrawalHold(student.id, student.continuingParticipation)),
    history: student.continuingParticipation.map(row => ({
      id: row.id, endedAt: row.endedAt, title: row.thesis.title, teamName: row.thesis.team.name,
      administrativeEnding: row.thesis.endReason === "NO_PARTICIPANTS_AFTER_WITHDRAWAL" &&
        row.endedAt?.getTime() === row.thesis.endedAt?.getTime(),
      reason: row.withdrawal?.reason, clearedAt: row.clearance?.clearedAt, clearanceReason: row.clearance?.reason,
    })),
  };
}
