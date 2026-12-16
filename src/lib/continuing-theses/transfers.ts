import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { TransferApprovalSide } from "@/generated/prisma/enums";
import { canAccessPortal } from "@/config/auth";
import { evaluateAcademicEligibility } from "@/lib/eligibility";
import { readEligibilityPolicy } from "@/lib/eligibility-policy";
import { prisma } from "@/lib/prisma";
import { hasLegacyThesisConflict, hasPendingProposalClaim } from "@/lib/proposals/participation";
import { TEAM_CAPACITY } from "@/lib/student-teams/operations";
import { hasWithdrawalRestriction, rosterInterventionMessage } from "@/lib/withdrawal-restrictions";
import { AcademicOperationError, academicText, claimAcademicWrite, requireAcademic } from "./academic-write";

type Tx = Prisma.TransactionClient;
type TransferPlan = { sourceThesisId: string; destinationThesisId: string; sourceParticipationId: string; replacementLeaderId: string | null };

const transferState = {
  id: true, teamId: true, endedAt: true, managementRevision: true, supervisorId: true,
  supervisor: { select: { user: { select: { role: true, isActive: true } } } },
  proposal: { select: { academicPeriodId: true, researchCellId: true, status: true } },
  team: { select: {
    academicPeriodId: true, status: true,
    members: { where: { status: "ACTIVE" }, select: { id: true } },
  } },
  participants: {
    where: { endedAt: null },
    select: {
      id: true, studentId: true, startedAt: true,
      student: { select: {
        department: true, completedCredits: true, cgpa: true,
        user: { select: { role: true, isActive: true, studentApprovedAt: true } },
      } },
      membership: { select: { id: true, groupId: true, studentId: true, role: true, status: true, joinedAt: true, leftAt: true } },
    },
  },
} satisfies Prisma.ContinuingThesisSelect;
type TransferThesis = Prisma.ContinuingThesisGetPayload<{ select: typeof transferState }>;

function checkRoster(thesis: TransferThesis, now: Date) {
  requireAcademic(!thesis.endedAt && thesis.team.status !== "DISBANDED" && thesis.proposal.status === "APPROVED" &&
    thesis.team.academicPeriodId === thesis.proposal.academicPeriodId, "Both theses must be ongoing with valid original teams.");
  requireAcademic(thesis.supervisor.user.role === "FACULTY" && thesis.supervisor.user.isActive,
    "Both teams need active assigned supervisors.");
  const roster = thesis.participants;
  const memberIds = new Set(thesis.team.members.map(member => member.id));
  requireAcademic(roster.length >= 1 && roster.length <= TEAM_CAPACITY && roster.length === memberIds.size &&
    roster.filter(row => row.membership.role === "LEADER").length === 1 &&
    roster.every(row => memberIds.has(row.membership.id) && row.membership.groupId === thesis.teamId &&
      row.membership.studentId === row.studentId && row.membership.status === "ACTIVE" && !row.membership.leftAt &&
      row.membership.joinedAt <= row.startedAt && row.startedAt <= now), "The live roster no longer matches continuing participation.");
}

export function requiredApprovals(source: string, destination: string): { supervisorId: string; side: TransferApprovalSide }[] {
  return source === destination ? [{ supervisorId: source, side: "BOTH" }] :
    [{ supervisorId: source, side: "SOURCE" }, { supervisorId: destination, side: "DESTINATION" }];
}

async function inspectPlan(tx: Tx, plan: TransferPlan, now: Date, expected?: { sourceRevision: number; destinationRevision: number }) {
  requireAcademic(plan.sourceThesisId !== plan.destinationThesisId, "Choose two different theses.");
  const theses = await tx.continuingThesis.findMany({
    where: { id: { in: [plan.sourceThesisId, plan.destinationThesisId] } }, select: transferState,
  });
  const source = theses.find(row => row.id === plan.sourceThesisId);
  const destination = theses.find(row => row.id === plan.destinationThesisId);
  requireAcademic(source && destination, "Both continuing theses must exist.");
  requireAcademic(!expected || (source.managementRevision === expected.sourceRevision &&
    destination.managementRevision === expected.destinationRevision), "A team changed. Cancel this stale case and submit a new one.");
  checkRoster(source, now);
  checkRoster(destination, now);
  requireAcademic(source.proposal.academicPeriodId === destination.proposal.academicPeriodId &&
    source.proposal.researchCellId === destination.proposal.researchCellId,
    "Transfers require both theses to share their original academic period and research cell.");
  const participant = source.participants.find(row => row.id === plan.sourceParticipationId);
  requireAcademic(participant, "The student no longer participates in the source thesis.");
  requireAcademic(source.participants.length > 1, "The source team must retain at least one participant.");
  requireAcademic(destination.participants.length < TEAM_CAPACITY, "The destination team has no open member place.");
  requireAcademic(!destination.participants.some(row => row.studentId === participant.studentId), "The student already participates in the destination.");
  const policy = await readEligibilityPolicy(tx);
  const eligible = (student: typeof participant.student) => student.user.role === "STUDENT" &&
    canAccessPortal(student.user) && evaluateAcademicEligibility(student, policy).status === "eligible";
  requireAcademic(eligible(participant.student), "The transferring student must have an active approved account and meet current thesis eligibility.");
  if (participant.membership.role === "LEADER") {
    const replacement = source.participants.find(row => row.membership.id === plan.replacementLeaderId && row.id !== participant.id);
    requireAcademic(replacement && eligible(replacement.student), "Choose an eligible remaining source participant as replacement leader.");
  } else {
    requireAcademic(!plan.replacementLeaderId, "A replacement leader is only permitted when the source leader transfers.");
  }
  const ids = [participant.studentId];
  requireAcademic(!await hasWithdrawalRestriction(tx, [...ids, ...destination.participants.map(row => row.studentId)]),
    rosterInterventionMessage);
  requireAcademic(!await hasPendingProposalClaim(tx, ids) && !await hasLegacyThesisConflict(tx, ids),
    "The student has conflicting proposal or legacy thesis participation.");
  return { source, destination, participant, approvals: requiredApprovals(source.supervisorId, destination.supervisorId) };
}

const decisionSelection = { id: true, supervisorId: true, side: true, status: true } as const;
async function pendingCase(tx: Tx, caseId: string) {
  const change = await tx.continuingMembershipChange.findUnique({ where: { id: caseId }, include: { decisions: { select: decisionSelection } } });
  requireAcademic(change?.status === "PENDING", "This transfer case is unavailable or already resolved.");
  return change;
}

async function inspectCase(tx: Tx, change: Awaited<ReturnType<typeof pendingCase>>, now: Date) {
  const state = await inspectPlan(tx, change, now, change);
  requireAcademic(state.participant.studentId === change.studentId && state.participant.membership.id === change.sourceMembershipId,
    "The original membership changed. Cancel this stale case and submit a new one.");
  requireAcademic(change.decisions.length === state.approvals.length &&
    state.approvals.every(required => change.decisions.some(row => row.supervisorId === required.supervisorId && row.side === required.side)),
    "The supervisor assignments changed. Cancel this stale case and submit a new one.");
  return state;
}

export async function transferBlocker(tx: Tx, caseId: string) {
  try {
    await inspectCase(tx, await pendingCase(tx, caseId), new Date());
    return null;
  } catch (error) {
    if (error instanceof AcademicOperationError) return error.message;
    throw error;
  }
}

export const transferOperations = {
  async create(userId: string, plan: TransferPlan, reason: string) {
    const validatedReason = academicText(reason, "a transfer reason", 2000);
    return prisma.$transaction(async tx => {
      await claimAcademicWrite(tx, userId, "ADMIN");
      const { source, destination, participant, approvals } = await inspectPlan(tx, plan, new Date());
      requireAcademic(!await tx.continuingMembershipChange.findFirst({
        where: { studentId: participant.studentId, status: "PENDING" }, select: { id: true },
      }), "This student already has an open transfer case.");
      return tx.continuingMembershipChange.create({
        data: {
          ...plan, reason: validatedReason, initiatedById: userId, studentId: participant.studentId,
          sourceMembershipId: participant.membership.id, sourceRevision: source.managementRevision,
          destinationRevision: destination.managementRevision, decisions: { create: approvals },
        },
        select: { id: true },
      });
    }, { timeout: 10000 });
  },

  async decide(userId: string, caseId: string, decision: "APPROVED" | "REJECTED", feedback: string, confirmed: boolean) {
    requireAcademic(confirmed, "Confirm your academic decision.");
    requireAcademic(decision === "APPROVED" || decision === "REJECTED", "Choose an available decision.");
    const reason = decision === "REJECTED" ? academicText(feedback, "rejection feedback", 2000) : null;
    return prisma.$transaction(async tx => {
      await claimAcademicWrite(tx, userId, "FACULTY");
      const change = await pendingCase(tx, caseId);
      const faculty = await tx.faculty.findUnique({ where: { userId }, select: { id: true } });
      const required = change.decisions.find(row => row.supervisorId === faculty?.id);
      requireAcademic(required?.status === "PENDING", "Only a required supervisor with a pending decision can decide this case.");
      const now = new Date();
      await inspectCase(tx, change, now);
      await tx.continuingTransferDecision.update({
        where: { id: required.id, status: "PENDING" },
        data: { status: decision, decidedAt: now, feedback: reason },
      });
      if (decision === "REJECTED") await tx.continuingMembershipChange.update({
        where: { id: caseId, status: "PENDING" }, data: { status: "REJECTED", resolvedById: userId, resolvedAt: now },
      });
    }, { timeout: 10000 });
  },

  async cancel(userId: string, caseId: string, reason: string) {
    const cancellationReason = academicText(reason, "a cancellation reason", 2000);
    return prisma.$transaction(async tx => {
      await claimAcademicWrite(tx, userId, "ADMIN");
      await pendingCase(tx, caseId);
      await tx.continuingMembershipChange.update({
        where: { id: caseId, status: "PENDING" },
        data: { status: "CANCELLED", cancellationReason, resolvedById: userId, resolvedAt: new Date() },
      });
    }, { timeout: 10000 });
  },

  async execute(userId: string, caseId: string, confirmed: boolean) {
    requireAcademic(confirmed, "Confirm execution of this transfer.");
    return prisma.$transaction(async tx => {
      await claimAcademicWrite(tx, userId, "ADMIN");
      const change = await pendingCase(tx, caseId);
      const now = new Date();
      const { source, destination, participant } = await inspectCase(tx, change, now);
      requireAcademic(change.decisions.every(row => row.status === "APPROVED"), "All required supervisor approvals are needed before execution.");
      await tx.continuingThesisParticipant.update({
        where: { id: participant.id, endedAt: null }, data: { endedAt: now, endReason: "TRANSFERRED" },
      });
      await tx.groupMember.update({
        where: { id: participant.membership.id, status: "ACTIVE" }, data: { status: "LEFT", leftAt: now },
      });
      if (change.replacementLeaderId) await tx.groupMember.update({
        where: { id: change.replacementLeaderId, status: "ACTIVE", role: "MEMBER" }, data: { role: "LEADER" },
      });
      const membership = await tx.groupMember.create({
        data: { groupId: destination.teamId, studentId: participant.studentId, role: "MEMBER", joinedAt: now },
        select: { id: true },
      });
      await tx.continuingThesisParticipant.create({
        data: { thesisId: destination.id, studentId: participant.studentId, membershipId: membership.id, startedAt: now },
      });
      await tx.teamInvitation.updateMany({
        where: { status: "PENDING", groupId: { in: [source.teamId, destination.teamId] } },
        data: { status: "CANCELLED", resolvedAt: now },
      });
      await tx.teamInvitation.updateMany({
        where: { status: "PENDING", recipientId: participant.studentId },
        data: { status: "CANCELLED", resolvedAt: now },
      });
      for (const thesis of [source, destination]) await tx.continuingThesis.update({
        where: { id: thesis.id, managementRevision: thesis.managementRevision }, data: { managementRevision: { increment: 1 } },
      });
      await tx.continuingMembershipChange.update({
        where: { id: caseId, status: "PENDING" }, data: { status: "EXECUTED", resolvedById: userId, resolvedAt: now },
      });
    }, { timeout: 10000 });
  },
};
