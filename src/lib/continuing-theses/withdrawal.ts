import "server-only";

import { canAccessPortal } from "@/config/auth";
import { prisma } from "@/lib/prisma";
import { latestWithdrawal, qualifyingWithdrawal, withdrawalHold, withdrawalOrder } from "@/lib/withdrawal-restrictions";
import { academicText, claimAcademicWrite, requireAcademic } from "./academic-write";

export async function recordThesisWithdrawal(userId: string, target: { thesisId: string; participationId: string; revision: number },
  input: { reason: string; consulted: boolean; confirmed: boolean; confirmEnding: boolean; replacementLeaderId: string | null }) {
  requireAcademic(input.confirmed && input.consulted, "Confirm the withdrawal and declare that appropriate offline consultation occurred.");
  const reason = academicText(input.reason, "a withdrawal reason", 2000);
  return prisma.$transaction(async tx => {
    await claimAcademicWrite(tx, userId, "ADMIN");
    const thesis = await tx.continuingThesis.findFirst({
      where: { id: target.thesisId, endedAt: null, managementRevision: target.revision },
      select: {
        id: true, teamId: true, managementRevision: true, proposal: { select: { status: true, academicPeriodId: true } },
        team: { select: { status: true, academicPeriodId: true, members: { where: { status: "ACTIVE" }, select: { id: true } } } },
        participants: { where: { endedAt: null }, select: {
          id: true, studentId: true, startedAt: true,
          membership: { select: { id: true, groupId: true, studentId: true, status: true, role: true, leftAt: true, joinedAt: true } },
          student: { select: { user: { select: { role: true, isActive: true, studentApprovedAt: true } } } },
        } },
      },
    });
    requireAcademic(thesis, "This thesis changed or ended. Reload before recording a withdrawal.");
    const departing = thesis.participants.find(row => row.id === target.participationId);
    requireAcademic(departing, "This participation already ended or no longer belongs to this thesis.");
    const now = new Date();
    const activeMembershipIds = new Set(thesis.team.members.map(row => row.id));
    requireAcademic(thesis.team.status !== "DISBANDED" && thesis.proposal.status === "APPROVED" &&
      thesis.team.academicPeriodId === thesis.proposal.academicPeriodId &&
      thesis.participants.length === activeMembershipIds.size &&
      thesis.participants.filter(row => row.membership.role === "LEADER").length === 1 &&
      thesis.participants.every(row => activeMembershipIds.has(row.membership.id) && row.membership.groupId === thesis.teamId &&
        row.membership.studentId === row.studentId && row.membership.status === "ACTIVE" && !row.membership.leftAt &&
        row.membership.joinedAt <= row.startedAt && row.startedAt <= now), "The active team and academic roster do not match.");
    const last = thesis.participants.length === 1;
    if (last) requireAcademic(input.confirmEnding, "Confirm the administrative ending because this is the final participant.");
    if (departing.membership.role === "LEADER" && !last) {
      const replacement = thesis.participants.find(row => row.id !== departing.id && row.membership.id === input.replacementLeaderId);
      requireAcademic(replacement?.student.user.role === "STUDENT" && canAccessPortal(replacement.student.user) &&
        replacement.membership.role === "MEMBER", "Choose an active, approved remaining participant as replacement leader.");
    } else {
      requireAcademic(!input.replacementLeaderId, "This withdrawal does not require a replacement leader.");
    }

    const previous = await tx.continuingThesisParticipant.findFirst({
      where: { studentId: departing.studentId, ...qualifyingWithdrawal }, orderBy: withdrawalOrder, select: { endedAt: true },
    });
    // Keep consecutive withdrawals ordered even if both are recorded within one millisecond.
    requireAcademic(!previous?.endedAt || previous.endedAt <= now, "The prior withdrawal time is ahead of the system clock.");
    const endedAt = previous?.endedAt?.getTime() === now.getTime() ? new Date(now.getTime() + 1) : now;
    await tx.continuingThesisParticipant.update({
      where: { id: departing.id, endedAt: null }, data: { endedAt, endReason: "WITHDRAWN" },
    });
    await tx.groupMember.update({
      where: { id: departing.membership.id, status: "ACTIVE", leftAt: null }, data: { status: "LEFT", leftAt: endedAt },
    });
    if (input.replacementLeaderId) await tx.groupMember.update({
      where: { id: input.replacementLeaderId, status: "ACTIVE", role: "MEMBER" }, data: { role: "LEADER" },
    });
    if (last) await tx.thesisGroup.update({ where: { id: thesis.teamId }, data: { status: "DISBANDED" } });
    await tx.teamInvitation.updateMany({
      where: { groupId: thesis.teamId, status: "PENDING" }, data: { status: "CANCELLED", resolvedAt: endedAt },
    });
    await tx.teamInvitation.updateMany({
      where: { recipientId: departing.studentId, status: "PENDING" }, data: { status: "CANCELLED", resolvedAt: endedAt },
    });
    // Transfer and reassignment cases keep their history and become stale on the new management revision.
    await tx.continuingThesis.update({
      where: { id: thesis.id, managementRevision: thesis.managementRevision, endedAt: null },
      data: { managementRevision: { increment: 1 }, ...(last ? { endedAt, endReason: "NO_PARTICIPANTS_AFTER_WITHDRAWAL" as const } : {}) },
    });
    await tx.continuingThesisWithdrawal.create({
      data: { participationId: departing.id, administratorId: userId, reason, consultationConfirmed: true,
        recordedAt: endedAt, replacementLeaderId: input.replacementLeaderId },
    });
    return { ended: last };
  }, { timeout: 10000 });
}

export async function clearWithdrawalRestriction(userId: string, studentId: string, expectedParticipationId: string, reason: string) {
  const justification = academicText(reason, "a clearance reason", 2000);
  return prisma.$transaction(async tx => {
    await claimAcademicWrite(tx, userId, "ADMIN");
    const student = await tx.student.findUnique({
      where: { id: studentId }, select: { id: true, continuingParticipation: latestWithdrawal },
    });
    requireAcademic(student, "The student is unavailable.");
    const latest = withdrawalHold(student.id, student.continuingParticipation);
    requireAcademic(latest && latest === expectedParticipationId, "The intervention changed. Reload and review the latest qualifying withdrawal.");
    const ended = student.continuingParticipation[0].endedAt!;
    const clearedAt = new Date(Math.max(Date.now(), ended.getTime()));
    return tx.withdrawalClearance.create({
      data: { studentId, qualifyingParticipationId: latest, administratorId: userId, reason: justification, clearedAt },
      select: { id: true },
    });
  }, { timeout: 10000 });
}
