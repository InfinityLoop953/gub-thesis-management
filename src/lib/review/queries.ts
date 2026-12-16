import "server-only";

import { ThesisProposalStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { readEligibilityPolicy } from "@/lib/eligibility-policy";
import { approvalBlockers, approvalFields, participantOutcome, reviewScope } from "./operations";
import { countUnassignedLegacyAllocations, supervisionWorkloads } from "./workload";

export const reviewStatuses = Object.values(ThesisProposalStatus);

export function listReviewCells(userId: string) {
  return prisma.researchCell.findMany({
    where: reviewScope(userId), select: { id: true, name: true, code: true }, orderBy: { name: "asc" },
  });
}

export function getReviewQueue(userId: string, cellId: string, period?: string, status?: string) {
  const selected = reviewStatuses.find(option => option === status);
  return prisma.researchCell.findFirst({
    where: { id: cellId, ...reviewScope(userId) },
    select: {
      id: true, name: true, code: true,
      proposals: {
        where: {
          ...(period ? { academicPeriodId: period } : {}),
          ...(status === "ALL" ? {} : { status: selected ?? { in: ["SUBMITTED", "UNDER_REVIEW"] } }),
        },
        orderBy: [{ submittedAt: "desc" }, { id: "asc" }],
        select: {
          id: true, title: true, status: true, submittedAt: true, teamName: true, academicYear: true, semester: true,
        },
      },
    },
  });
}

export function listReviewPeriods(userId: string, cellId: string) {
  return prisma.academicPeriod.findMany({
    where: { proposals: { some: { researchCellId: cellId, researchCell: reviewScope(userId) } } },
    select: { id: true, semester: true, academicYear: true, status: true },
    orderBy: [{ academicYear: "desc" }, { semester: "desc" }],
  });
}

export function getReviewDetail(userId: string, cellId: string, proposalId: string) {
  return prisma.$transaction(async tx => {
    const proposal = await tx.thesisProposal.findFirst({
      where: { id: proposalId, researchCellId: cellId, researchCell: reviewScope(userId) },
      select: {
        ...approvalFields, status: true, reviewRevision: true, teamName: true, semester: true, academicYear: true,
        submittedAt: true, problemStatement: true, motivation: true, researchCellName: true, researchCellCode: true,
        preferredFacultyName: true, reviewStartedByName: true, reviewStartedAt: true, decidedByName: true, decidedAt: true,
        withdrawnAt: true, consultationConfirmed: true, decisionFeedback: true, alternativeReason: true,
        alternativeAgreed: true, selfConsultationConfirmed: true,
        participants: { select: { ...approvalFields.participants.select, name: true, studentCode: true }, orderBy: { name: "asc" } },
        continuingThesis: { select: { initialSupervisorName: true, allocatedAt: true } },
        researchCell: { select: { name: true, faculty: {
          where: { faculty: { user: { role: "FACULTY" } } }, orderBy: { faculty: { user: { name: "asc" } } },
          select: { faculty: { select: {
            id: true, revisedTeamLimit: true, selectionMethod: true, minCgpa: true,
            user: { select: { id: true, name: true, isActive: true } },
          } } },
        } } },
      },
    });
    if (!proposal) return null;
    const open = proposal.status === "SUBMITTED" || proposal.status === "UNDER_REVIEW";
    const { team, participants, researchCell, ...review } = proposal;
    const policy = open ? await readEligibilityPolicy(tx) : null;
    const workload = open ? await supervisionWorkloads(tx, researchCell.faculty.map(({ faculty }) => faculty.id)) : null;
    return {
      ...review, currentCellName: researchCell.name,
      preferredUnavailable: open && !researchCell.faculty.some(({ faculty }) => faculty.id === proposal.preferredFacultyId),
      unassignedAllocations: open ? await countUnassignedLegacyAllocations(tx) : 0,
      blockers: open ? await approvalBlockers(tx, proposal, policy) : [],
      participants: participants.map(({ name, studentCode, role, studentId }) => {
        const member = team.members.find(row => row.studentId === studentId);
        return { name, studentCode, role, outcome: open ? member ? participantOutcome(member, policy) : "No active membership" : null };
      }),
      supervisors: open ? researchCell.faculty.map(({ faculty }) => {
        const item = workload!.get(faculty.id)!;
        const self = faculty.user.id === userId;
        let blocker = null;
        if (!faculty.user.isActive) blocker = "Inactive faculty account";
        else if (self && faculty.id !== proposal.preferredFacultyId) blocker = "A Head cannot self-allocate as an alternative";
        else if (item.needsReconciliation) blocker = "Allocation records need reconciliation";
        else if (faculty.revisedTeamLimit !== null && item.teams.size >= faculty.revisedTeamLimit) blocker = "No capacity for another allocation";
        return { id: faculty.id, name: faculty.user.name, limit: faculty.revisedTeamLimit, workload: item.teams.size, self, blocker,
          selectionMethod: faculty.selectionMethod, minCgpa: faculty.selectionMethod === "MINIMUM_CGPA" ? faculty.minCgpa : null };
      }) : [],
    };
  });
}

export function listSupervision(userId: string) {
  return prisma.continuingThesis.findMany({
    where: { endedAt: null, supervisor: { userId, user: { role: "FACULTY", isActive: true } } },
    select: { id: true, title: true, allocatedAt: true, team: { select: { name: true } },
      topicRevisions: { orderBy: { revision: "desc" }, take: 1, select: { title: true } },
      proposal: { select: { semester: true, academicYear: true } } },
    orderBy: [{ allocatedAt: "desc" }, { id: "asc" }],
  });
}
