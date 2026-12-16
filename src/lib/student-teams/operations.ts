import "server-only";

import { randomUUID } from "node:crypto";
import { canAccessPortal } from "@/config/auth";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { getCurrentAcademicPeriod } from "@/lib/academic-periods/periods";
import { getActivityWindowState, getReorganizationDeadlineState } from "@/lib/academic-periods/schedule";
import { evaluateAcademicEligibility, type EligibilityPolicy } from "@/lib/eligibility";
import { readEligibilityPolicy } from "@/lib/eligibility-policy";
import { prisma } from "@/lib/prisma";
import { ACTIVE_PROPOSAL_STATUSES, hasRevisedParticipation } from "@/lib/proposals/participation";
import { hasWithdrawalRestriction } from "@/lib/withdrawal-restrictions";

export const TEAM_CAPACITY = 3;
type Tx = Prisma.TransactionClient;
export type TeamFailureCode = "FORBIDDEN" | "UNAVAILABLE" | "PERIOD_CHANGED" | "WINDOW_CLOSED" |
  "ALREADY_MEMBER" | "INELIGIBLE" | "FULL" | "LOCKED" | "DUPLICATE" |
  "STALE" | "TRANSFER_REQUIRED" | "NOT_SOLO" | "BUSY" | "CLEARANCE";

class Denied extends Error {
  constructor(readonly code: TeamFailureCode) { super(code); }
}

function requireCondition(condition: unknown, code: TeamFailureCode): asserts condition {
  if (!condition) throw new Denied(code);
}

const studentSelect = {
  id: true, studentCode: true, department: true, completedCredits: true, cgpa: true,
  user: { select: { name: true, role: true, isActive: true, studentApprovedAt: true } },
  memberships: { where: { status: "ACTIVE" }, select: { id: true }, take: 1 },
} satisfies Prisma.StudentSelect;

type StudentState = Prisma.StudentGetPayload<{ select: typeof studentSelect }>;

function eligible(student: StudentState, policy: EligibilityPolicy | null) {
  return student.user.role === "STUDENT" && canAccessPortal(student.user) &&
    evaluateAcademicEligibility(student, policy).status === "eligible";
}

function candidateCode(code: string) {
  return code.trim().toUpperCase();
}

async function readTeam(tx: Tx, groupId: string, participantId?: string) {
  const team = await tx.thesisGroup.findFirst({
    where: { id: groupId, ...(participantId ? { members: { some: { studentId: participantId, status: "ACTIVE" } } } : {}) },
    select: {
      id: true, status: true, academicPeriodId: true, allocationStatus: true, allocatedFacultyId: true,
      allocatedAt: true, allocatedTopic: true,
      members: { where: { status: "ACTIVE" }, select: { id: true, studentId: true, role: true, student: { select: studentSelect } } },
      applications: { select: { id: true }, take: 1 },
      proposals: { where: { status: { in: [...ACTIVE_PROPOSAL_STATUSES] } }, select: { id: true }, take: 1 },
      continuingThesis: { select: { id: true } },
    },
  });
  requireCondition(team?.academicPeriodId && team.status !== "DISBANDED", "UNAVAILABLE");
  requireCondition(team.applications.length === 0 && team.proposals.length === 0 && !team.continuingThesis && team.allocationStatus === "NOT_ALLOCATED" &&
    team.allocatedFacultyId === null && team.allocatedAt === null && team.allocatedTopic === null, "LOCKED");
  requireCondition(team.members.length >= 1 && team.members.length <= TEAM_CAPACITY &&
    team.members.filter(member => member.role === "LEADER").length === 1, "UNAVAILABLE");
  requireCondition(!await hasRevisedParticipation(tx, team.members.map(member => member.studentId)), "LOCKED");
  return { ...team, academicPeriodId: team.academicPeriodId };
}

async function readPeriod(tx: Tx, expectedPeriodId: string) {
  const period = await getCurrentAcademicPeriod(tx);
  requireCondition(period?.id === expectedPeriodId, "PERIOD_CHANGED");
  return period;
}

type CurrentPeriod = Awaited<ReturnType<typeof readPeriod>>;

function formationState(period: CurrentPeriod, now: Date) {
  return getActivityWindowState(period.teamFormationOpensAt, period.teamFormationClosesAt, now);
}

function canReorganize(period: CurrentPeriod, now: Date) {
  return period.teamFormationOpensAt !== null && now >= period.teamFormationOpensAt &&
    getReorganizationDeadlineState(period.teamReorganizationDeadlineAt, now) === "PENDING";
}

function admissionWindow(period: CurrentPeriod, now: Date): "OPEN" | "CLOSED" {
  const state = formationState(period, now);
  requireCondition(state === "OPEN" || (state === "CLOSED" && canReorganize(period, now)), "WINDOW_CLOSED");
  return state;
}

async function checkPriorParticipation(
  tx: Tx, periodId: string, studentId: string, state: "OPEN" | "CLOSED", failure: "UNAVAILABLE" | "WINDOW_CLOSED",
) {
  if (state === "OPEN") return;
  const previous = await tx.groupMember.findFirst({
    where: { studentId, status: "LEFT", group: { academicPeriodId: periodId } },
    select: { id: true },
  });
  requireCondition(previous, failure);
}

function cancelPending(tx: Tx, where: Prisma.TeamInvitationWhereInput, now: Date) {
  return tx.teamInvitation.updateMany({
    where: { ...where, status: "PENDING" },
    data: { status: "CANCELLED", resolvedAt: now },
  });
}

const invitationSelect = {
  id: true, inviterId: true, recipientId: true, status: true, createdAt: true, resolvedAt: true,
  group: { select: { id: true, name: true, status: true, academicPeriod: { select: { id: true, academicYear: true, semester: true, status: true } } } },
  inviter: { select: { user: { select: { name: true } } } },
  recipient: { select: { user: { select: { name: true } } } },
} satisfies Prisma.TeamInvitationSelect;

function invitationSummary(invitation: Prisma.TeamInvitationGetPayload<{ select: typeof invitationSelect }>) {
  const { id, status, createdAt, resolvedAt, group, inviter, recipient } = invitation;
  return { id, status, createdAt, resolvedAt, group, inviter, recipient };
}

function memberships(tx: Tx, studentId: string) {
  return tx.groupMember.findMany({
    where: { studentId },
    orderBy: [{ joinedAt: "desc" }, { id: "desc" }],
    select: {
      id: true, role: true, status: true, joinedAt: true, leftAt: true,
      group: { select: {
        id: true, name: true, status: true,
        academicPeriod: { select: { id: true, academicYear: true, semester: true, status: true } },
      } },
    },
  });
}

function currentTeam(tx: Tx, studentId: string) {
  return tx.groupMember.findFirst({
    where: { studentId, status: "ACTIVE" },
    select: {
      id: true, role: true, group: { select: {
        id: true, name: true, status: true,
        academicPeriod: { select: {
          id: true, semester: true, academicYear: true, status: true,
          teamFormationOpensAt: true, teamFormationClosesAt: true, teamReorganizationDeadlineAt: true,
        } },
        members: { where: { status: "ACTIVE" }, orderBy: [{ joinedAt: "asc" }, { id: "asc" }], select: {
          id: true, role: true, student: { select: { studentCode: true, user: { select: { name: true } } } },
        } },
      } },
    },
  });
}

async function invitations(tx: Tx, studentId: string) {
  const orderBy = [{ createdAt: "desc" }, { id: "desc" }] as const;
  return {
    incoming: await tx.teamInvitation.findMany({
      where: { recipientId: studentId }, orderBy: [...orderBy], select: invitationSelect,
    }),
    outgoing: await tx.teamInvitation.findMany({
      where: { inviterId: studentId }, orderBy: [...orderBy], select: invitationSelect,
    }),
  };
}

async function availability(check: () => unknown | Promise<unknown>) {
  try {
    await check();
    return null;
  } catch (error) {
    if (error instanceof Denied) return error.code;
    throw error;
  }
}

async function checkCreation(tx: Tx, actor: StudentState, period: CurrentPeriod, now: Date, policy: EligibilityPolicy | null) {
  requireCondition(!actor.memberships.length, "ALREADY_MEMBER");
  requireCondition(formationState(period, now) === "OPEN", "WINDOW_CLOSED");
  requireCondition(eligible(actor, policy), "INELIGIBLE");
  requireCondition(!await hasWithdrawalRestriction(tx, [actor.id]), "CLEARANCE");
  requireCondition(!await hasRevisedParticipation(tx, [actor.id]), "LOCKED");
}

// Callers must derive userId from requireRole("STUDENT"), never from client input.
// The transaction rechecks account access, ownership, scheduling and roster state.
export function createTeamOperations(db: PrismaClient, clock: () => Date = () => new Date()) {
  async function run<T>(userId: string, operation: (tx: Tx, actor: StudentState, now: Date) => Promise<T>) {
    try {
      const value = await db.$transaction(async tx => {
        const actor = await tx.student.findUnique({ where: { userId }, select: studentSelect });
        requireCondition(actor && actor.user.role === "STUDENT" && canAccessPortal(actor.user), "FORBIDDEN");
        return operation(tx, actor, clock());
      });
      return { ok: true as const, value };
    } catch (error) {
      if (error instanceof Denied) return { ok: false as const, code: error.code };
      const code = (error as { code?: string })?.code;
      if (code === "P2002") return { ok: false as const, code: "DUPLICATE" as const };
      if (code === "P2025") return { ok: false as const, code: "STALE" as const };
      if (["P1008", "P2028", "P2034", "SQLITE_BUSY", "SQLITE_LOCKED"].some(item => code?.startsWith(item))) {
        return { ok: false as const, code: "BUSY" as const };
      }
      throw error;
    }
  }

  async function inviteContext(tx: Tx, actor: StudentState, groupId: string, now: Date, snapshot?: {
    period: CurrentPeriod | null; policy: EligibilityPolicy | null;
  }) {
    const team = await readTeam(tx, groupId, actor.id);
    requireCondition(team.members.some(m => m.studentId === actor.id && m.role === "LEADER"), "FORBIDDEN");
    requireCondition(team.members.length < TEAM_CAPACITY, "FULL");
    const period = snapshot ? snapshot.period : await readPeriod(tx, team.academicPeriodId);
    requireCondition(period?.id === team.academicPeriodId, "PERIOD_CHANGED");
    const window = admissionWindow(period, now);
    const policy = snapshot ? snapshot.policy : await readEligibilityPolicy(tx);
    requireCondition(team.members.every(m => eligible(m.student, policy)), "INELIGIBLE");
    requireCondition(!await hasWithdrawalRestriction(tx, team.members.map(member => member.studentId)), "UNAVAILABLE");
    return { period, policy, window } as const;
  }

  async function findCandidate(tx: Tx, actor: StudentState, code: string, policy: EligibilityPolicy | null) {
    const candidate = await tx.student.findUnique({ where: { studentCode: candidateCode(code) }, select: studentSelect });
    requireCondition(candidate && candidate.id !== actor.id && !candidate.memberships.length && eligible(candidate, policy), "UNAVAILABLE");
    requireCondition(!await hasRevisedParticipation(tx, [candidate.id]), "UNAVAILABLE");
    requireCondition(!await hasWithdrawalRestriction(tx, [candidate.id]), "UNAVAILABLE");
    return candidate;
  }

  async function checkAcceptance(tx: Tx, actor: StudentState, now: Date, invitation: {
    groupId: string; inviterId: string; status: string;
  }, snapshot?: { period: CurrentPeriod | null; policy: EligibilityPolicy | null }) {
    requireCondition(invitation.status === "PENDING", "STALE");
    requireCondition(!actor.memberships.length, "ALREADY_MEMBER");
    requireCondition(!await hasWithdrawalRestriction(tx, [actor.id]), "CLEARANCE");
    requireCondition(!await hasRevisedParticipation(tx, [actor.id]), "LOCKED");
    const team = await readTeam(tx, invitation.groupId);
    requireCondition(team.members.some(m => m.studentId === invitation.inviterId && m.role === "LEADER"), "STALE");
    requireCondition(team.members.length < TEAM_CAPACITY, "FULL");
    const period = snapshot ? snapshot.period : await readPeriod(tx, team.academicPeriodId);
    requireCondition(period?.id === team.academicPeriodId, "PERIOD_CHANGED");
    await checkPriorParticipation(tx, period.id, actor.id, admissionWindow(period, now), "WINDOW_CLOSED");
    const policy = snapshot ? snapshot.policy : await readEligibilityPolicy(tx);
    requireCondition(eligible(actor, policy) && team.members.every(m => eligible(m.student, policy)), "INELIGIBLE");
    requireCondition(!await hasWithdrawalRestriction(tx, team.members.map(member => member.studentId)), "UNAVAILABLE");
    return team;
  }

  async function reorganizationTeam(tx: Tx, groupId: string, actorId: string, now: Date) {
    const team = await readTeam(tx, groupId, actorId);
    requireCondition(canReorganize(await readPeriod(tx, team.academicPeriodId), now), "WINDOW_CLOSED");
    return team;
  }

  return {
    createTeam(userId: string, expectedPeriodId: string) {
      return run(userId, async (tx, actor, now) => {
        requireCondition(!actor.memberships.length, "ALREADY_MEMBER");
        const period = await readPeriod(tx, expectedPeriodId);
        await checkCreation(tx, actor, period, now, await readEligibilityPolicy(tx));
        const id = randomUUID();
        const team = await tx.thesisGroup.create({
          data: {
            id, name: `Team ${id.slice(0, 13).toUpperCase()}`, academicPeriodId: period.id,
            members: { create: { studentId: actor.id, role: "LEADER", joinedAt: now } },
          },
          select: { id: true, name: true },
        });
        await cancelPending(tx, { recipientId: actor.id }, now);
        return team;
      });
    },

    getMemberships(userId: string) {
      return run(userId, (tx, actor) => memberships(tx, actor.id));
    },

    getCurrentTeam(userId: string) {
      return run(userId, (tx, actor) => currentTeam(tx, actor.id));
    },

    getTeamPage(userId: string) {
      return run(userId, async (tx, actor, now) => {
        const period = await getCurrentAcademicPeriod(tx);
        const policy = await readEligibilityPolicy(tx);
        const membership = await currentTeam(tx, actor.id);
        const history = await memberships(tx, actor.id);
        const { incoming, outgoing } = await invitations(tx, actor.id);
        const snapshot = { period, policy };
        const createBlocked = await availability(async () => {
          requireCondition(period, "PERIOD_CHANGED");
          await checkCreation(tx, actor, period, now, policy);
        });
        const inviteBlocked = membership && await availability(() => inviteContext(tx, actor, membership.group.id, now, snapshot));
        const rosterBlocked = membership && await availability(() => reorganizationTeam(tx, membership.group.id, actor.id, now));
        const incomingWithAvailability = [];
        for (const invitation of incoming) {
          const blocked = invitation.status === "PENDING" ? await availability(() => checkAcceptance(tx, actor, now, {
            ...invitation, groupId: invitation.group.id,
            // Use the stored inviter identity, never the displayed name.
            inviterId: invitation.inviterId,
          }, snapshot)) : null;
          incomingWithAvailability.push({ ...invitationSummary(invitation), blocked });
        }
        const outgoingWithAvailability = [];
        for (const invitation of outgoing) {
          const pending = invitation.status === "PENDING";
          let available = false;
          if (pending) {
            const recipient = await tx.student.findUnique({ where: { id: invitation.recipientId }, select: studentSelect });
            available = Boolean(recipient && !(await availability(() => checkAcceptance(
              tx, recipient, now, { ...invitation, groupId: invitation.group.id }, snapshot,
            ))));
          }
          outgoingWithAvailability.push({
            ...invitationSummary(invitation), available,
            canCancel: pending && membership?.role === "LEADER" && membership.group.id === invitation.group.id,
          });
        }
        return {
          period, membership, history, createBlocked, inviteBlocked, rosterBlocked,
          eligibility: evaluateAcademicEligibility(actor, policy).status,
          formation: period ? formationState(period, now) : null,
          reorganizationOpen: period ? canReorganize(period, now) : false,
          incoming: incomingWithAvailability,
          outgoing: outgoingWithAvailability,
        };
      });
    },

    findTeammate(userId: string, groupId: string, code: string) {
      return run(userId, async (tx, actor, now) => {
        const { period, policy, window } = await inviteContext(tx, actor, groupId, now);
        const recipient = await findCandidate(tx, actor, code, policy);
        await checkPriorParticipation(tx, period.id, recipient.id, window, "UNAVAILABLE");
        const pending = await tx.teamInvitation.findFirst({
          where: { groupId, recipientId: recipient.id, status: "PENDING" },
          select: { id: true },
        });
        return { name: recipient.user.name, canInvite: !pending };
      });
    },

    sendInvitation(userId: string, groupId: string, code: string) {
      return run(userId, async (tx, actor, now) => {
        const { period, policy, window } = await inviteContext(tx, actor, groupId, now);
        const recipient = await findCandidate(tx, actor, code, policy);
        await checkPriorParticipation(tx, period.id, recipient.id, window, "UNAVAILABLE");
        return tx.teamInvitation.create({
          data: { groupId, inviterId: actor.id, recipientId: recipient.id, createdAt: now },
          select: { id: true },
        });
      });
    },

    getInvitations(userId: string) {
      return run(userId, async (tx, actor) => {
        const { incoming, outgoing } = await invitations(tx, actor.id);
        return { incoming: incoming.map(invitationSummary), outgoing: outgoing.map(invitationSummary) };
      });
    },

    acceptInvitation(userId: string, invitationId: string) {
      return run(userId, async (tx, actor, now) => {
        const invitation = await tx.teamInvitation.findFirst({ where: { id: invitationId, recipientId: actor.id } });
        requireCondition(invitation, "UNAVAILABLE");
        const team = await checkAcceptance(tx, actor, now, invitation);
        await tx.teamInvitation.update({
          where: { id: invitation.id, status: "PENDING" }, data: { status: "ACCEPTED", resolvedAt: now },
        });
        const membership = await tx.groupMember.create({
          data: { groupId: team.id, studentId: actor.id, joinedAt: now }, select: { id: true },
        });
        await cancelPending(tx, { recipientId: actor.id }, now);
        if (team.members.length + 1 === TEAM_CAPACITY) await cancelPending(tx, { groupId: team.id }, now);
        return membership;
      });
    },

    declineInvitation(userId: string, invitationId: string) {
      return run(userId, (tx, actor, now) => tx.teamInvitation.update({
        where: { id: invitationId, recipientId: actor.id, status: "PENDING" },
        data: { status: "DECLINED", resolvedAt: now }, select: { id: true },
      }));
    },

    cancelInvitation(userId: string, invitationId: string) {
      return run(userId, (tx, actor, now) => tx.teamInvitation.update({
        where: {
          id: invitationId, status: "PENDING",
          group: { members: { some: { studentId: actor.id, status: "ACTIVE", role: "LEADER" } } },
        },
        data: { status: "CANCELLED", resolvedAt: now }, select: { id: true },
      }));
    },

    leaveTeam(userId: string, groupId: string, membershipId: string) {
      return run(userId, async (tx, actor, now) => {
        const team = await reorganizationTeam(tx, groupId, actor.id, now);
        const membership = team.members.find(m => m.studentId === actor.id);
        requireCondition(membership?.id === membershipId, "STALE");
        requireCondition(membership.role !== "LEADER", "TRANSFER_REQUIRED");
        return tx.groupMember.update({
          where: { id: membership.id, status: "ACTIVE" },
          data: { status: "LEFT", leftAt: now }, select: { id: true },
        });
      });
    },

    transferLeadership(userId: string, groupId: string, targetMembershipId: string) {
      return run(userId, async (tx, actor, now) => {
        const team = await reorganizationTeam(tx, groupId, actor.id, now);
        const leader = team.members.find(m => m.studentId === actor.id && m.role === "LEADER");
        requireCondition(leader, "FORBIDDEN");
        const target = team.members.find(m => m.id === targetMembershipId && m.role === "MEMBER");
        requireCondition(target, "STALE");
        requireCondition(eligible(target.student, await readEligibilityPolicy(tx)), "INELIGIBLE");
        await tx.groupMember.update({ where: { id: leader.id, status: "ACTIVE", role: "LEADER" }, data: { role: "MEMBER" } });
        await tx.groupMember.update({ where: { id: target.id, status: "ACTIVE", role: "MEMBER" }, data: { role: "LEADER" } });
        await cancelPending(tx, { groupId, inviterId: actor.id }, now);
        return { id: target.id };
      });
    },

    dissolveSoloTeam(userId: string, groupId: string) {
      return run(userId, async (tx, actor, now) => {
        const team = await reorganizationTeam(tx, groupId, actor.id, now);
        const leader = team.members.find(m => m.studentId === actor.id && m.role === "LEADER");
        requireCondition(leader, "FORBIDDEN");
        requireCondition(team.members.length === 1, "NOT_SOLO");
        await tx.groupMember.update({ where: { id: leader.id, status: "ACTIVE" }, data: { status: "LEFT", leftAt: now } });
        await cancelPending(tx, { groupId }, now);
        return tx.thesisGroup.update({ where: { id: groupId }, data: { status: "DISBANDED" }, select: { id: true } });
      });
    },
  };
}

export const teamOperations = createTeamOperations(prisma);
