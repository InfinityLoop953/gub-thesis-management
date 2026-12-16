import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { requiredApprovals, transferBlocker } from "./transfers";

const thesisSummary = {
  id: true, endedAt: true, managementRevision: true, supervisorId: true, supervisorName: true,
  team: { select: { name: true } },
  proposal: { select: { semester: true, academicYear: true, researchCellName: true } },
} satisfies Prisma.ContinuingThesisSelect;
const caseSummary = {
  id: true, status: true, initiatedAt: true, sourceRevision: true, destinationRevision: true,
  student: { select: { user: { select: { name: true } } } },
  sourceThesis: { select: thesisSummary }, destinationThesis: { select: thesisSummary },
  decisions: { orderBy: { side: "asc" }, select: { status: true, side: true, supervisorId: true,
    supervisor: { select: { user: { select: { name: true, id: true } } } } } },
} satisfies Prisma.ContinuingMembershipChangeSelect;

type Summary = Prisma.ContinuingMembershipChangeGetPayload<{ select: typeof caseSummary }>;
export function transferStatus(change: Summary, blocker?: string | null) {
  if (change.status !== "PENDING") return { REJECTED: "Rejected", CANCELLED: "Cancelled", EXECUTED: "Executed" }[change.status];
  if (blocker || change.sourceThesis.endedAt || change.destinationThesis.endedAt ||
      change.sourceThesis.managementRevision !== change.sourceRevision ||
      change.destinationThesis.managementRevision !== change.destinationRevision) return "Stale";
  const required = requiredApprovals(change.sourceThesis.supervisorId, change.destinationThesis.supervisorId);
  if (required.length !== change.decisions.length ||
      required.some(item => !change.decisions.some(row => row.side === item.side && row.supervisorId === item.supervisorId))) return "Stale";
  return change.decisions.every(row => row.status === "APPROVED") ? "Ready" : "Pending";
}

function facultyScope(userId: string): Prisma.ContinuingMembershipChangeWhereInput {
  const supervisor = { userId, user: { isActive: true, role: "FACULTY" as const } };
  return { OR: [
    { sourceThesis: { supervisor }, decisions: { some: { supervisor, side: { in: ["SOURCE", "BOTH"] } } } },
    { destinationThesis: { supervisor }, decisions: { some: { supervisor, side: { in: ["DESTINATION", "BOTH"] } } } },
  ] };
}

export function listSupervisorTransfers(userId: string, thesisId?: string) {
  return prisma.continuingMembershipChange.findMany({
    where: { AND: [facultyScope(userId), ...(thesisId ? [{ OR: [{ sourceThesisId: thesisId }, { destinationThesisId: thesisId }] }] : [])] },
    select: caseSummary, orderBy: [{ initiatedAt: "desc" }, { id: "asc" }],
  });
}

export function listAdminTransfers() {
  return prisma.continuingMembershipChange.findMany({ select: caseSummary, orderBy: [{ initiatedAt: "desc" }, { id: "asc" }] });
}

export function getTransferCase(caseId: string, viewer: { role: "ADMIN" | "FACULTY"; id: string }) {
  return prisma.$transaction(async tx => {
    const change = await tx.continuingMembershipChange.findFirst({
      where: { id: caseId, ...(viewer.role === "FACULTY" ? facultyScope(viewer.id) : {}) },
      select: {
        ...caseSummary, reason: true, resolvedAt: true, cancellationReason: true,
        initiatedBy: { select: { name: true } }, resolvedBy: { select: { name: true } },
        replacementLeader: { select: { student: { select: { user: { select: { name: true } } } } } },
        decisions: { ...caseSummary.decisions, select: { ...caseSummary.decisions.select, decidedAt: true, feedback: true } },
      },
    });
    if (!change) return null;
    const blocker = change.status === "PENDING" ? await transferBlocker(tx, caseId) : null;
    return { ...change, blocker, displayStatus: transferStatus(change, blocker) };
  });
}
