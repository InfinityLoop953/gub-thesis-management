import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { ACTIVE_APPLICATION_STATUSES } from "@/config/academic";

export const PENDING_PROPOSAL_STATUSES = ["SUBMITTED", "UNDER_REVIEW"] as const;
export const ACTIVE_PROPOSAL_STATUSES = [...PENDING_PROPOSAL_STATUSES, "APPROVED"] as const;

type Tx = Prisma.TransactionClient;

export async function hasRevisedParticipation(tx: Tx, studentIds: string[], exceptProposalId?: string) {
  const active = await tx.continuingThesisParticipant.findFirst({
    where: { studentId: { in: studentIds }, endedAt: null }, select: { id: true },
  });
  return Boolean(active) || await hasPendingProposalClaim(tx, studentIds, exceptProposalId);
}

export async function hasPendingProposalClaim(tx: Tx, studentIds: string[], exceptProposalId?: string) {
  const pending = await tx.thesisProposalParticipant.findFirst({
    where: {
      studentId: { in: studentIds }, releasedAt: null, proposal: {
        id: exceptProposalId ? { not: exceptProposalId } : undefined, status: { in: [...PENDING_PROPOSAL_STATUSES] },
      },
    },
    select: { proposalId: true },
  });
  return Boolean(pending);
}

export async function hasLegacyThesisConflict(tx: Tx, studentIds: string[]) {
  const direct = await tx.application.findFirst({
    where: { submittedById: { in: studentIds }, status: { in: [...ACTIVE_APPLICATION_STATUSES] } },
    select: { id: true },
  });
  if (direct) return true;

  // Only inspect histories that actually link one of these students to the affected group.
  const groups = await tx.thesisGroup.findMany({
    where: {
      members: { some: { studentId: { in: studentIds } } },
      OR: [
        { applications: { some: { status: { in: [...ACTIVE_APPLICATION_STATUSES] } } } },
        { allocationStatus: "ALLOCATED" }, { allocatedFacultyId: { not: null } },
        { allocatedAt: { not: null } }, { allocatedTopic: { not: null } },
      ],
    },
    select: {
      allocationStatus: true, allocatedAt: true, allocatedFacultyId: true, allocatedTopic: true,
      members: { where: { studentId: { in: studentIds } }, select: { status: true, joinedAt: true, leftAt: true } },
      applications: {
        where: { status: { in: [...ACTIVE_APPLICATION_STATUSES] } }, select: { submittedAt: true },
      },
    },
  });
  return groups.some(group => {
    const allocated = group.allocationStatus === "ALLOCATED" || group.allocatedFacultyId !== null ||
      group.allocatedTopic !== null || group.allocatedAt !== null;
    const events = group.applications.map(application => application.submittedAt);
    if (allocated && !group.allocatedAt) return true;
    if (group.allocatedAt) events.push(group.allocatedAt);
    return group.members.some(membership => {
      // A current or malformed interval cannot reliably exclude participation.
      if (membership.status === "ACTIVE" || !membership.leftAt || membership.leftAt <= membership.joinedAt) return true;
      const endedAt = membership.leftAt;
      return events.some(at => membership.joinedAt <= at && at < endedAt);
    });
  });
}
