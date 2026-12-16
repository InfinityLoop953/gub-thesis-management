import "server-only";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { canAccessPortal } from "@/config/auth";
import { evaluateAcademicEligibility, type EligibilityPolicy } from "@/lib/eligibility";
import { readEligibilityPolicy } from "@/lib/eligibility-policy";
import { prisma } from "@/lib/prisma";
import { hasLegacyThesisConflict, hasRevisedParticipation } from "@/lib/proposals/participation";
import { hasWithdrawalRestriction, rosterInterventionMessage } from "@/lib/withdrawal-restrictions";
import { assertCellHead, cellHeadMembership } from "@/lib/research-cells/authorization";
import { hasLegacyAllocation, supervisionWorkloads } from "./workload";

type Tx = Prisma.TransactionClient;
type Target = { cellId: string; proposalId: string; revision: number };
type Decision = {
  feedback: string; confirmed: boolean; consultation: boolean; archivedAcknowledged: boolean;
};
export type Approval = Decision & {
  supervisorId: string; alternativeReason: string; alternativeAgreed: boolean; selfConsultation: boolean;
};

export class ReviewError extends Error {}

export const approvalFields = {
  id: true, title: true, teamId: true, academicPeriodId: true, researchCellId: true, preferredFacultyId: true,
  academicPeriod: { select: { status: true } },
  participants: { select: { studentId: true, membershipId: true, role: true, releasedAt: true } },
  team: { select: {
    status: true, academicPeriodId: true, allocationStatus: true, allocatedFacultyId: true, allocatedAt: true, allocatedTopic: true,
    continuingThesis: { select: { id: true } },
    members: { where: { status: "ACTIVE" }, select: {
      id: true, role: true, studentId: true, joinedAt: true, leftAt: true,
      student: { select: {
        department: true, completedCredits: true, cgpa: true,
        user: { select: { role: true, isActive: true, studentApprovedAt: true } },
      } },
    } },
  } },
} satisfies Prisma.ThesisProposalSelect;

type ApprovalProposal = Prisma.ThesisProposalGetPayload<{ select: typeof approvalFields }>;

export function participantOutcome(member: ApprovalProposal["team"]["members"][number], policy: EligibilityPolicy | null) {
  if (member.student.user.role !== "STUDENT" || !canAccessPortal(member.student.user)) return "Inactive or unapproved account";
  const status = evaluateAcademicEligibility(member.student, policy).status;
  return {
    eligible: "Eligible", incomplete: "Incomplete academic profile", ineligible: "Does not meet current policy",
    unavailable: "Eligibility policy unavailable",
  }[status];
}

export async function approvalBlockers(tx: Tx, proposal: ApprovalProposal, policy: EligibilityPolicy | null) {
  const { participants, team } = proposal;
  if (team.status === "DISBANDED" || team.academicPeriodId !== proposal.academicPeriodId ||
      team.members.length < 1 || team.members.length > 3 || team.members.filter(row => row.role === "LEADER").length !== 1 ||
      participants.length !== team.members.length || participants.some(row => row.releasedAt !== null ||
        !team.members.some(member => member.id === row.membershipId && member.studentId === row.studentId &&
          member.role === row.role && member.leftAt === null))) {
    return ["The active roster and unreleased participation must match the submitted roster."];
  }
  const ids = participants.map(row => row.studentId);
  if (await hasWithdrawalRestriction(tx, ids)) return [rosterInterventionMessage];
  if (team.continuingThesis || hasLegacyAllocation(team) ||
      await hasRevisedParticipation(tx, ids, proposal.id) || await hasLegacyThesisConflict(tx, ids)) {
    return ["A continuing thesis, legacy application or allocation, or another proposal conflicts with this roster."];
  }
  if (!policy || team.members.some(member => participantOutcome(member, policy) !== "Eligible")) {
    return ["Every participant must be active, approved and meet the current global academic eligibility policy."];
  }
  return [];
}

export const reviewScope = (userId: string) => ({ isActive: true, faculty: { some: cellHeadMembership(userId) } });

async function claim(tx: Tx, userId: string, target: Target, status: "SUBMITTED" | "UNDER_REVIEW") {
  // The first statement is a scoped write. SQLite serializes competing writers before any workload reads.
  const claim = await tx.thesisProposal.updateMany({
    where: {
      id: target.proposalId, researchCellId: target.cellId, researchCell: reviewScope(userId),
      reviewRevision: target.revision, status,
    },
    data: { reviewRevision: { increment: 1 } },
  });
  if (!claim.count) throw new ReviewError("This proposal changed or you no longer have review authority. Reload the page.");
  const facultyId = await assertCellHead(tx, userId, target.cellId);
  return tx.faculty.findUniqueOrThrow({ where: { id: facultyId }, select: { id: true, user: { select: { name: true } } } });
}

function decisionText(decision: Decision, rejection: boolean, archived: boolean) {
  if (!decision.confirmed || !decision.consultation) throw new ReviewError("Confirm the decision and that academic consultation occurred offline.");
  if (archived && !decision.archivedAcknowledged) throw new ReviewError("Acknowledge that this proposal belongs to an archived period.");
  const feedback = decision.feedback.trim();
  if ((rejection && !feedback) || feedback.length > 2000) {
    throw new ReviewError(rejection ? "Enter student-visible rejection feedback of up to 2,000 characters." : "Keep approval remarks to 2,000 characters.");
  }
  return feedback || null;
}

export function createReviewOperations(db: PrismaClient, clock: () => Date = () => new Date()) {
  return {
    start(userId: string, target: Target) {
      return db.$transaction(async tx => {
        const actor = await claim(tx, userId, target, "SUBMITTED");
        await tx.thesisProposal.update({
          where: { id: target.proposalId },
          data: { status: "UNDER_REVIEW", reviewStartedById: actor.id, reviewStartedByName: actor.user.name, reviewStartedAt: clock() },
        });
      }, { timeout: 10000 });
    },

    reject(userId: string, target: Target, decision: Decision) {
      return db.$transaction(async tx => {
        const actor = await claim(tx, userId, target, "UNDER_REVIEW");
        const proposal = await tx.thesisProposal.findUniqueOrThrow({
          where: { id: target.proposalId }, select: { academicPeriod: { select: { status: true } } },
        });
        const feedback = decisionText(decision, true, proposal.academicPeriod.status === "ARCHIVED");
        const now = clock();
        await tx.thesisProposal.update({
          where: { id: target.proposalId },
          data: { status: "REJECTED", decidedById: actor.id, decidedByName: actor.user.name, decidedAt: now, decisionFeedback: feedback, consultationConfirmed: true },
        });
        await tx.thesisProposalParticipant.updateMany({
          where: { proposalId: target.proposalId, releasedAt: null }, data: { releasedAt: now },
        });
      }, { timeout: 10000 });
    },

    approve(userId: string, target: Target, decision: Approval) {
      return db.$transaction(async tx => {
        const actor = await claim(tx, userId, target, "UNDER_REVIEW");
        const proposal = await tx.thesisProposal.findUniqueOrThrow({ where: { id: target.proposalId }, select: approvalFields });
        const feedback = decisionText(decision, false, proposal.academicPeriod.status === "ARCHIVED");
        const blockers = await approvalBlockers(tx, proposal, await readEligibilityPolicy(tx));
        if (blockers.length) throw new ReviewError(blockers[0]);
        const alternative = decision.supervisorId !== proposal.preferredFacultyId;
        const self = decision.supervisorId === actor.id;
        const reason = decision.alternativeReason.trim();
        if (alternative && self) throw new ReviewError("A Head cannot appoint themselves as an alternative supervisor.");
        if (alternative && (!reason || reason.length > 2000 || !decision.alternativeAgreed)) {
          throw new ReviewError("Give a student-visible reason (up to 2,000 characters) and confirm offline agreement with the supervisor and all participants.");
        }
        if (self && !decision.selfConsultation) throw new ReviewError("Confirm that another relevant faculty member was consulted.");
        const affiliation = await tx.researchCellFaculty.findFirst({
          where: { researchCellId: proposal.researchCellId, facultyId: decision.supervisorId, faculty: { user: { isActive: true, role: "FACULTY" } } },
          select: { faculty: { select: { id: true, revisedTeamLimit: true, user: { select: { name: true } } } } },
        });
        if (!affiliation) throw new ReviewError("Select a currently active supervisor affiliated with this research cell.");
        const supervisor = affiliation.faculty;
        const workload = (await supervisionWorkloads(tx, [supervisor.id])).get(supervisor.id)!;
        if (workload.needsReconciliation) throw new ReviewError("This supervisor has inconsistent allocation records that need reconciliation.");
        if (supervisor.revisedTeamLimit !== null && workload.teams.size >= supervisor.revisedTeamLimit) {
          throw new ReviewError("This supervisor has no revised capacity for a new allocation.");
        }
        const now = clock();
        if (proposal.team.members.some(member => member.joinedAt > now)) {
          throw new ReviewError("The roster has a membership that starts after the allocation time.");
        }
        await tx.thesisProposal.update({
          where: { id: proposal.id },
          data: {
            status: "APPROVED", decidedById: actor.id, decidedByName: actor.user.name, decidedAt: now,
            decisionFeedback: feedback, consultationConfirmed: true, alternativeReason: alternative ? reason : null,
            alternativeAgreed: alternative, selfConsultationConfirmed: self,
            continuingThesis: { create: {
              teamId: proposal.teamId, supervisorId: supervisor.id, supervisorName: supervisor.user.name,
              initialSupervisorId: supervisor.id, initialSupervisorName: supervisor.user.name,
              title: proposal.title, allocatedAt: now,
              participants: { create: proposal.participants.map(({ studentId, membershipId }) => ({
                studentId, membershipId, startedAt: now,
              })) },
            } },
          },
        });
        const released = await tx.thesisProposalParticipant.updateMany({
          where: { proposalId: proposal.id, releasedAt: null }, data: { releasedAt: now },
        });
        if (released.count !== proposal.participants.length) throw new ReviewError("The submitted roster changed. Reload the proposal.");
      }, { timeout: 10000 });
    },
  };
}

export const reviewOperations = createReviewOperations(prisma);
