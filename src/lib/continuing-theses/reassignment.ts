import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { assertCellHead } from "@/lib/research-cells/authorization";
import { hasLegacyAllocation, supervisionWorkloads } from "@/lib/review/workload";
import { academicText, claimAcademicWrite, requireAcademic } from "./academic-write";

type Tx = Prisma.TransactionClient;
const reassignmentThesis = {
  id: true, endedAt: true, managementRevision: true, supervisorId: true, supervisorName: true,
  team: { select: { status: true, allocationStatus: true, allocatedFacultyId: true, allocatedAt: true, allocatedTopic: true } },
  proposal: { select: { id: true, teamId: true, status: true, researchCellId: true } }, teamId: true,
} satisfies Prisma.ContinuingThesisSelect;
type Thesis = Prisma.ContinuingThesisGetPayload<{ select: typeof reassignmentThesis }>;

function validateThesis(thesis: Thesis | null): asserts thesis is Thesis {
  requireAcademic(thesis && !thesis.endedAt && thesis.team.status !== "DISBANDED" && thesis.proposal.status === "APPROVED" &&
    thesis.proposal.teamId === thesis.teamId, "Only an ongoing approved thesis can be reassigned.");
}

export async function listReplacementSupervisors(tx: Tx, cellId: string, headId: string, outgoingId: string, candidateId?: string) {
  const members = await tx.researchCellFaculty.findMany({
    where: { researchCellId: cellId, researchCell: { isActive: true },
      facultyId: candidateId ? { equals: candidateId, notIn: [headId, outgoingId] } : { notIn: [headId, outgoingId] },
      faculty: { user: { role: "FACULTY", isActive: true } } },
    select: { faculty: { select: { id: true, revisedTeamLimit: true, user: { select: { name: true } } } } },
    orderBy: { faculty: { user: { name: "asc" } } },
  });
  const workloads = await supervisionWorkloads(tx, members.map(row => row.faculty.id));
  return members.map(({ faculty }) => {
    const workload = workloads.get(faculty.id)!;
    return {
      id: faculty.id, name: faculty.user.name, workload: workload.teams.size, limit: faculty.revisedTeamLimit,
      blocker: workload.needsReconciliation ? "Allocation records need reconciliation." :
        faculty.revisedTeamLimit !== null && workload.teams.size >= faculty.revisedTeamLimit ? "No revised supervision capacity is available." : null,
    };
  });
}

async function pendingCase(tx: Tx, caseId: string) {
  const row = await tx.supervisorReassignmentCase.findUnique({
    where: { id: caseId }, include: { thesis: { select: reassignmentThesis } },
  });
  requireAcademic(row?.status === "PENDING", "This reassignment case is unavailable or already resolved.");
  return row;
}

export const reassignmentOperations = {
  async open(userId: string, thesisId: string, expectedRevision: number, reason: string) {
    const rationale = academicText(reason, "a reassignment reason", 2000);
    return prisma.$transaction(async tx => {
      await claimAcademicWrite(tx, userId, "ADMIN");
      const thesis = await tx.continuingThesis.findUnique({ where: { id: thesisId }, select: reassignmentThesis });
      validateThesis(thesis);
      requireAcademic(thesis.managementRevision === expectedRevision, "The thesis changed. Reload before opening a case.");
      requireAcademic(!await tx.supervisorReassignmentCase.findFirst({
        where: { thesisId, status: "PENDING" }, select: { id: true },
      }), "This thesis already has an open reassignment case.");
      return tx.supervisorReassignmentCase.create({
        data: { thesisId, initiatedById: userId, reason: rationale, expectedRevision,
          outgoingSupervisorId: thesis.supervisorId, outgoingSupervisorName: thesis.supervisorName },
        select: { id: true },
      });
    }, { timeout: 10000 });
  },

  async cancel(userId: string, caseId: string, reason: string) {
    const cancellationReason = academicText(reason, "a cancellation reason", 2000);
    return prisma.$transaction(async tx => {
      await claimAcademicWrite(tx, userId, "ADMIN");
      await pendingCase(tx, caseId);
      await tx.supervisorReassignmentCase.update({
        where: { id: caseId, status: "PENDING" },
        data: { status: "CANCELLED", cancelledById: userId, cancelledAt: new Date(), cancellationReason },
      });
    }, { timeout: 10000 });
  },

  async decide(userId: string, caseId: string, input: {
    decision: "APPROVE" | "REJECT"; replacementId: string; explanation: string; confirmed: boolean; consulted: boolean;
  }) {
    requireAcademic(input.decision === "APPROVE" || input.decision === "REJECT", "Choose an academic decision.");
    requireAcademic(input.confirmed && input.consulted, "Confirm your decision and declare the appropriate offline academic consultation.");
    const explanation = academicText(input.explanation, "a decision explanation", 2000);
    return prisma.$transaction(async tx => {
      await claimAcademicWrite(tx, userId, "FACULTY");
      const row = await pendingCase(tx, caseId);
      const thesis = row.thesis;
      const headId = await assertCellHead(tx, userId, thesis.proposal.researchCellId);
      validateThesis(thesis);
      requireAcademic(thesis.managementRevision === row.expectedRevision && thesis.supervisorId === row.outgoingSupervisorId,
        "The thesis changed. Ask an Administrator to replace this stale case.");
      const head = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
      const history = { decidedById: headId, decidedByName: head.name, decidedAt: new Date(), explanation, consultationConfirmed: true };
      if (input.decision === "REJECT") {
        return tx.supervisorReassignmentCase.update({
          where: { id: caseId, status: "PENDING" }, data: { ...history, status: "REJECTED" },
        });
      }
      requireAcademic(input.replacementId !== thesis.supervisorId, "Choose a different supervisor.");
      requireAcademic(input.replacementId !== headId, "The deciding Head cannot assign this thesis to themselves.");
      requireAcademic(!hasLegacyAllocation(thesis.team), "Reconcile the team's legacy allocation before reassignment.");
      const [replacement] = await listReplacementSupervisors(tx, thesis.proposal.researchCellId, headId, thesis.supervisorId, input.replacementId);
      requireAcademic(replacement, "Choose an active replacement affiliated with this research cell.");
      requireAcademic(!replacement.blocker, replacement.blocker ?? "Reassignment is unavailable.");
      await tx.continuingThesis.update({
        where: { id: thesis.id, managementRevision: row.expectedRevision, supervisorId: row.outgoingSupervisorId, endedAt: null },
        data: { supervisorId: replacement.id, supervisorName: replacement.name, managementRevision: { increment: 1 } },
      });
      return tx.supervisorReassignmentCase.update({
        where: { id: caseId, status: "PENDING" },
        data: { ...history, status: "EXECUTED", replacementSupervisorId: replacement.id, replacementSupervisorName: replacement.name },
      });
    }, { timeout: 10000 });
  },
};
