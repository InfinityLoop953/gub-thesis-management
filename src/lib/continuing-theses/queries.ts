import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

const activeMembership = { status: "ACTIVE", leftAt: null } as const;
const summary = {
  title: true, supervisorName: true, allocatedAt: true,
  team: { select: { name: true } },
  proposal: { select: { problemStatement: true, semester: true, academicYear: true } },
} satisfies Prisma.ContinuingThesisSelect;

const topicHistory = {
  orderBy: { revision: "desc" },
  select: { revision: true, title: true, description: true, revisedAt: true, supervisorName: true },
} satisfies Prisma.ContinuingThesis$topicRevisionsArgs;

const detail = {
  ...summary, initialSupervisorName: true,
  topicRevisions: { ...topicHistory, select: { ...topicHistory.select, reason: true } },
  proposal: { select: { ...summary.proposal.select, title: true, preferredFacultyName: true, motivation: true } },
  participants: {
    where: { endedAt: null, membership: activeMembership },
    orderBy: [{ membership: { role: "asc" } }, { startedAt: "asc" }, { id: "asc" }],
    select: { id: true, membership: { select: { id: true, role: true } }, student: { select: { user: { select: { name: true } } } } },
  },
} satisfies Prisma.ContinuingThesisSelect;

export function getSupervisedThesis(userId: string, thesisId: string) {
  return prisma.continuingThesis.findFirst({
    where: { id: thesisId, endedAt: null, supervisor: { userId, user: { role: "FACULTY", isActive: true } } },
    select: detail,
  });
}

export async function getAdminThesis(thesisId: string) {
  const thesis = await prisma.continuingThesis.findUnique({
    where: { id: thesisId }, select: { ...detail, endedAt: true, endReason: true, managementRevision: true, proposal: {
      select: { ...detail.proposal.select, academicPeriodId: true, researchCellId: true, researchCellName: true },
    } },
  });
  if (!thesis) return null;
  const destinations = thesis.endedAt ? [] : await prisma.continuingThesis.findMany({
    where: { id: { not: thesisId }, endedAt: null, proposal: {
      academicPeriodId: thesis.proposal.academicPeriodId, researchCellId: thesis.proposal.researchCellId, status: "APPROVED",
    } },
    select: { id: true, team: { select: { name: true } }, supervisorName: true,
      _count: { select: { participants: { where: { endedAt: null } } } } },
    orderBy: { team: { name: "asc" } },
  });
  return { thesis, destinations };
}

export async function listAdminTheses(search: string, lifecycle: string) {
  const theses = await prisma.continuingThesis.findMany({
    where: {
      endedAt: lifecycle === "ended" ? { not: null } : lifecycle === "all" ? undefined : null,
      OR: search ? [{ team: { name: { contains: search } } }, { supervisorName: { contains: search } },
        { proposal: { researchCellName: { contains: search } } }] : undefined,
    },
    select: {
      id: true, endedAt: true, team: { select: { name: true } }, supervisorName: true,
      supervisor: { select: { user: { select: { isActive: true, role: true } }, researchCells: { select: { researchCellId: true } } } },
      proposal: { select: { academicYear: true, semester: true, researchCellName: true, researchCellId: true } },
    },
    orderBy: [{ allocatedAt: "desc" }, { id: "asc" }],
  });
  return theses.map(({ supervisor, ...thesis }) => ({
    ...thesis, unavailable: !thesis.endedAt && (!supervisor.user.isActive || supervisor.user.role !== "FACULTY" ||
      !supervisor.researchCells.some(row => row.researchCellId === thesis.proposal.researchCellId)),
  })).filter(thesis => lifecycle !== "unavailable" || thesis.unavailable);
}

export async function getCurrentStudentThesis(userId: string) {
  const participation = await prisma.continuingThesisParticipant.findFirst({
    where: {
      endedAt: null, thesis: { endedAt: null },
      student: { userId, user: { role: "STUDENT", isActive: true, studentApprovedAt: { not: null } } },
      membership: { ...activeMembership, student: { userId } },
    },
    select: {
      thesis: { select: { ...summary, teamId: true, topicRevisions: topicHistory, participants: {
        where: { endedAt: null, membership: activeMembership }, orderBy: [{ membership: { role: "asc" } }, { id: "asc" }],
        select: { id: true, membership: { select: { role: true } }, student: { select: { user: { select: { name: true } } } } },
      }, reassignments: {
        where: { status: "EXECUTED" }, orderBy: { decidedAt: "desc" },
        select: { id: true, outgoingSupervisorName: true, replacementSupervisorName: true, decidedAt: true },
      } } },
      startedAt: true,
      membership: { select: { groupId: true, role: true } },
    },
  });
  if (!participation || participation.membership.groupId !== participation.thesis.teamId) return null;
  const { title, supervisorName, allocatedAt, team, proposal, topicRevisions, participants, reassignments } = participation.thesis;
  return {
    title, supervisorName, allocatedAt, team, proposal, role: participation.membership.role, participants,
    currentTopic: topicRevisions[0] ?? { title, description: proposal.problemStatement },
    topicHistory: topicRevisions.filter(revision => revision.revisedAt >= participation.startedAt),
    supervisionHistory: reassignments.filter(row => row.decidedAt && row.decidedAt >= participation.startedAt),
  };
}

export function getStudentTransfers(userId: string) {
  return prisma.continuingMembershipChange.findMany({
    where: { student: { userId }, status: "EXECUTED" },
    select: { id: true, resolvedAt: true,
      sourceThesis: { select: { team: { select: { name: true } } } },
      destinationThesis: { select: { team: { select: { name: true } } } } },
    orderBy: { resolvedAt: "desc" },
  });
}
