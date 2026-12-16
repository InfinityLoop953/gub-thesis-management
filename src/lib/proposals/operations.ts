import "server-only";

import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { canAccessPortal } from "@/config/auth";
import { getCurrentAcademicPeriod } from "@/lib/academic-periods/periods";
import { getActivityWindowState } from "@/lib/academic-periods/schedule";
import { evaluateAcademicEligibility } from "@/lib/eligibility";
import { readEligibilityPolicy } from "@/lib/eligibility-policy";
import { prisma } from "@/lib/prisma";
import { ACTIVE_PROPOSAL_STATUSES, hasLegacyThesisConflict, hasRevisedParticipation } from "./participation";
import { hasWithdrawalRestriction, rosterInterventionMessage } from "@/lib/withdrawal-restrictions";

type Tx = Prisma.TransactionClient;
const userFields = { role: true, isActive: true, studentApprovedAt: true, name: true, email: true } as const;
const activeFaculty = { role: "FACULTY", isActive: true } as const;
export const PROPOSAL_COURSE = { courseCode: "CSE 400", courseType: "Thesis" } as const;

export type ProposalInput = {
  title: string; problemStatement: string; motivation: string;
  researchCellId: string; preferredFacultyId: string;
};

export class ProposalError extends Error {
  constructor(readonly code: keyof typeof proposalMessages) { super(proposalMessages[code]); }
}

export const proposalMessages = {
  ACCOUNT: "An active, approved student account is required.",
  TEAM: "Join or create a managed team to submit a proposal.",
  LEADER: "Only the current team leader can submit or withdraw a proposal.",
  ROSTER: "The team must have one to three participants and exactly one leader.",
  PROFILE: "Every participant must have an active, approved account and meet the global academic eligibility policy with a complete profile.",
  POLICY: "Academic eligibility settings are unavailable.",
  CLEARANCE: rosterInterventionMessage,
  PERIOD: "Your team must belong to the current academic period.",
  WINDOW: "The proposal submission window is closed or has not opened.",
  CONFLICT: "A participant or team has an active application, proposal, or allocation. Contact an Administrator if the conflict is unexpected.",
  STALE: "The team roster or academic period changed. Review the updated preview before confirming again.",
  CELL: "Choose an active research cell with a currently authorized Head.",
  FACULTY: "Choose an active affiliated supervisor whose revised team limit is not zero.",
  WITHDRAW: "This proposal is unavailable for withdrawal.",
  BUSY: "Another change is in progress. Review the current details and try again.",
} as const;

async function loadRoster(tx: Tx, userId: string) {
  const actor = await tx.student.findUnique({
    where: { userId },
    select: { id: true, user: { select: userFields } },
  });
  if (!actor || actor.user.role !== "STUDENT" || !canAccessPortal(actor.user)) throw new ProposalError("ACCOUNT");
  const team = await tx.thesisGroup.findFirst({
    where: { members: { some: { studentId: actor.id, status: "ACTIVE" } }, status: { not: "DISBANDED" } },
    select: {
      id: true, name: true, academicPeriodId: true,
      members: {
        where: { status: "ACTIVE" }, orderBy: { id: "asc" },
        select: { id: true, role: true, studentId: true, student: {
          select: { studentCode: true, phone: true, department: true, completedCredits: true, cgpa: true, user: { select: userFields } },
        } },
      },
    },
  });
  return { actor, team };
}

async function readiness(tx: Tx, userId: string, now: Date) {
  const { actor, team } = await loadRoster(tx, userId);
  const period = await getCurrentAcademicPeriod(tx);
  const leader = team?.members.some(member => member.studentId === actor.id && member.role === "LEADER") ?? false;
  const revision = team && createHash("sha256").update(JSON.stringify([
    team.id, team.academicPeriodId, period?.id, team.members.map(row => [row.id, row.studentId, row.role]),
  ])).digest("hex");
  const unavailable = (code: keyof typeof proposalMessages) => ({ actor, team, period, leader, revision, code });
  if (!team?.academicPeriodId) return unavailable("TEAM");
  if (team.members.length < 1 || team.members.length > 3 || team.members.filter(row => row.role === "LEADER").length !== 1) {
    return unavailable("ROSTER");
  }
  if (!period || period.id !== team.academicPeriodId) return unavailable("PERIOD");
  if (getActivityWindowState(period.proposalSubmissionOpensAt, period.proposalSubmissionClosesAt, now) !== "OPEN") {
    return unavailable("WINDOW");
  }
  const policy = await readEligibilityPolicy(tx);
  if (!policy) return unavailable("POLICY");
  if (team.members.some(({ student }) => student.user.role !== "STUDENT" || !canAccessPortal(student.user) ||
      evaluateAcademicEligibility(student, policy).status !== "eligible")) return unavailable("PROFILE");
  const ids = team.members.map(row => row.studentId);
  if (await hasWithdrawalRestriction(tx, ids)) return unavailable("CLEARANCE");
  const activeTeam = await tx.thesisProposal.findFirst({
    where: { teamId: team.id, status: { in: [...ACTIVE_PROPOSAL_STATUSES] } }, select: { id: true },
  });
  if (activeTeam || await hasRevisedParticipation(tx, ids) || await hasLegacyThesisConflict(tx, ids)) return unavailable("CONFLICT");
  return { actor, team, period, leader, revision, code: null };
}

export function createProposalOperations(db: PrismaClient, clock: () => Date = () => new Date()) {
  return {
    async preview(userId: string) {
      const state = await db.$transaction(tx => readiness(tx, userId, clock()));
      const { actor, team, period, leader, revision, code } = state;
      return {
        code: code ?? (leader ? null : "LEADER" as const), leader, revision,
        team: team?.academicPeriodId ? {
          name: team.name, members: team.members.map(({ role, student, studentId }) => ({
            role, name: student.user.name,
            own: studentId === actor.id ? { studentCode: student.studentCode, email: student.user.email, phone: student.phone } : null,
          })),
        } : null,
        period: period?.id === team?.academicPeriodId && period ? { semester: period.semester, academicYear: period.academicYear } : null,
      };
    },

    submit(userId: string, expectedRevision: string, input: ProposalInput) {
      return db.$transaction(async tx => {
        const now = clock();
        const state = await readiness(tx, userId, now);
        const { actor, team, period, code } = state;
        if (expectedRevision !== state.revision) throw new ProposalError("STALE");
        if (!state.leader) throw new ProposalError("LEADER");
        if (code || !team || !period) throw new ProposalError(code ?? "TEAM");
        const cell = await tx.researchCell.findFirst({
          where: { id: input.researchCellId, isActive: true, faculty: {
            some: { isHead: true, faculty: { user: activeFaculty } },
          } },
          select: { id: true, name: true, code: true },
        });
        if (!cell) throw new ProposalError("CELL");
        const supervisor = await tx.researchCellFaculty.findFirst({
          where: { researchCellId: cell.id, facultyId: input.preferredFacultyId, faculty: {
            user: activeFaculty, OR: [{ revisedTeamLimit: null }, { revisedTeamLimit: { gt: 0 } }],
          } },
          select: { facultyId: true, faculty: { select: { user: { select: { name: true } } } } },
        });
        if (!supervisor) throw new ProposalError("FACULTY");
        const proposal = await tx.thesisProposal.create({
          data: {
            teamId: team.id, teamName: team.name, academicPeriodId: period.id, semester: period.semester,
            academicYear: period.academicYear, submittedById: actor.id, submittedAt: now, ...PROPOSAL_COURSE,
            title: input.title, problemStatement: input.problemStatement, motivation: input.motivation,
            researchCellId: cell.id, researchCellName: cell.name, researchCellCode: cell.code,
            preferredFacultyId: supervisor.facultyId, preferredFacultyName: supervisor.faculty.user.name,
            participants: { create: team.members.map(({ id, role, studentId, student }) => ({
              membershipId: id, role, studentId, name: student.user.name, studentCode: student.studentCode,
              email: student.user.email, phone: student.phone,
            })) },
          },
          select: { id: true },
        });
        await tx.teamInvitation.updateMany({
          where: { groupId: team.id, status: "PENDING" }, data: { status: "CANCELLED", resolvedAt: now },
        });
        return proposal;
      }, { timeout: 10000 });
    },

    withdraw(userId: string, proposalId: string) {
      return db.$transaction(async tx => {
        const { actor, team } = await loadRoster(tx, userId);
        if (!team?.academicPeriodId || !team.members.some(row => row.studentId === actor.id && row.role === "LEADER")) {
          throw new ProposalError("LEADER");
        }
        const now = clock();
        const result = await tx.thesisProposal.updateMany({
          where: { id: proposalId, teamId: team.id, status: { in: ["SUBMITTED", "UNDER_REVIEW"] }, participants: { some: { studentId: actor.id, releasedAt: null } } },
          data: { status: "WITHDRAWN", withdrawnById: actor.id, withdrawnAt: now, reviewRevision: { increment: 1 } },
        });
        if (!result.count) throw new ProposalError("WITHDRAW");
        await tx.thesisProposalParticipant.updateMany({
          where: { proposalId, releasedAt: null }, data: { releasedAt: now },
        });
      }, { timeout: 10000 });
    },
  };
}

export const proposalOperations = createProposalOperations(prisma);
