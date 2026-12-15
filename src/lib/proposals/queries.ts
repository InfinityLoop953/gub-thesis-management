import "server-only";

import { toInterests } from "@/lib/applications/applicant";
import { prisma } from "@/lib/prisma";

const selection = {
  id: true, title: true, submittedAt: true, status: true, teamName: true, semester: true, academicYear: true,
  researchCellName: true, preferredFacultyName: true,
} as const;
const activeFaculty = { role: "FACULTY", isActive: true } as const;

export function listProposals(userId: string) {
  return prisma.thesisProposal.findMany({
    where: { participants: { some: { student: { userId } } } },
    select: { ...selection, continuingThesis: { select: { supervisorName: true } } },
    orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
  });
}

export async function getProposal(userId: string, id: string) {
  const proposal = await prisma.thesisProposal.findFirst({
    where: { id, participants: { some: { student: { userId } } } },
    select: {
      ...selection, courseCode: true, courseType: true, problemStatement: true, motivation: true,
      researchCellCode: true, withdrawnAt: true,
      reviewStartedAt: true, decidedAt: true, decisionFeedback: true, alternativeReason: true,
      continuingThesis: { select: { supervisorName: true, allocatedAt: true } },
      participants: { orderBy: [{ role: "asc" }, { name: "asc" }], select: { name: true, role: true } },
      researchCell: {
        select: { isActive: true, faculty: {
          where: { isHead: true, faculty: { user: activeFaculty } }, select: { facultyId: true },
        } },
      },
      team: { select: { status: true, members: {
        where: { status: "ACTIVE", role: "LEADER", student: { userId } }, select: { id: true },
      } } },
    },
  });
  if (!proposal) return null;
  // The second query selects contact data only for the authenticated participant.
  const own = await prisma.thesisProposalParticipant.findFirstOrThrow({
    where: { proposalId: id, student: { userId } },
    select: { studentCode: true, email: true, phone: true },
  });
  const { researchCell, team, ...snapshot } = proposal;
  return {
    ...snapshot, own, reviewAvailable: researchCell.isActive && researchCell.faculty.length > 0,
    canWithdraw: (proposal.status === "SUBMITTED" || proposal.status === "UNDER_REVIEW") &&
      team.status !== "DISBANDED" && team.members.length > 0,
  };
}

export async function getProposalOptions() {
  const cells = await prisma.researchCell.findMany({
    where: { isActive: true }, orderBy: [{ name: "asc" }, { id: "asc" }],
    select: {
      id: true, name: true, code: true,
      faculty: {
        where: { faculty: { user: activeFaculty } }, orderBy: { faculty: { user: { name: "asc" } } },
        select: { facultyId: true, isHead: true, faculty: { select: {
          designation: true, department: true, researchInterests: true, revisedTeamLimit: true,
          selectionMethod: true, minCgpa: true, user: { select: { name: true } },
        } } },
      },
    },
  });
  return cells.map(cell => ({
    id: cell.id, name: cell.name, code: cell.code, hasHead: cell.faculty.some(entry => entry.isHead),
    faculty: cell.faculty.map(({ facultyId, faculty }) => ({
      id: facultyId, name: faculty.user.name, designation: faculty.designation, department: faculty.department,
      researchInterests: toInterests(faculty.researchInterests), revisedTeamLimit: faculty.revisedTeamLimit,
      selectionMethod: faculty.selectionMethod, minCgpa: faculty.selectionMethod === "MINIMUM_CGPA" ? faculty.minCgpa : null,
    })),
  }));
}
