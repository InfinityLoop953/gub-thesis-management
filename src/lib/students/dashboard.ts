import "server-only";

import { ACADEMIC_RULES } from "@/config/academic";
import type {
  AllocationStatus,
  ApplicationStatus,
} from "@/generated/prisma/enums";
import { requireRole } from "@/lib/auth/dal";
import { getCreditProgress, isCreditEligible } from "@/lib/eligibility";
import { prisma } from "@/lib/prisma";

export type GroupCompletion = "COMPLETE" | "NEEDS_MEMBERS" | "NEEDS_REVIEW";

export type StudentDashboardData = {
  name: string;
  studentCode: string;
  department: string;
  cgpa: number;
  completedCredits: number;
  progress: ReturnType<typeof getCreditProgress>;
  group: {
    name: string;
    memberCount: number;
    requiredSize: number;
    completion: GroupCompletion;
    allocationStatus: AllocationStatus;
    members: { key: string; name: string; isLeader: boolean; isYou: boolean }[];
  } | null;
  application: {
    status: ApplicationStatus;
    proposedTopic: string;
    facultyName: string;
  } | null;
};

const ACTIVE_APPLICATION_STATUSES: ApplicationStatus[] = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "ACCEPTED",
];

function getCompletion(creditsByMember: number[]): GroupCompletion {
  const { requiredGroupSize } = ACADEMIC_RULES;
  if (creditsByMember.length < requiredGroupSize) return "NEEDS_MEMBERS";
  if (creditsByMember.length > requiredGroupSize) return "NEEDS_REVIEW";
  return creditsByMember.every(isCreditEligible) ? "COMPLETE" : "NEEDS_REVIEW";
}

// Takes no student ID: the record always comes from the verified session.
export async function getStudentDashboard(): Promise<StudentDashboardData | null> {
  const user = await requireRole("STUDENT");

  const student = await prisma.student.findUnique({
    where: { userId: user.id },
    select: {
      id: true,
      studentCode: true,
      department: true,
      cgpa: true,
      completedCredits: true,
      memberships: {
        where: { status: "ACTIVE", group: { status: { not: "DISBANDED" } } },
        take: 1,
        select: {
          group: {
            select: {
              name: true,
              allocationStatus: true,
              members: {
                where: { status: "ACTIVE" },
                orderBy: [{ role: "asc" }, { joinedAt: "asc" }, { id: "asc" }],
                select: {
                  id: true,
                  role: true,
                  studentId: true,
                  student: {
                    select: {
                      completedCredits: true,
                      user: { select: { name: true } },
                    },
                  },
                },
              },
              applications: {
                orderBy: { submittedAt: "desc" },
                select: {
                  status: true,
                  proposedTopic: true,
                  faculty: { select: { user: { select: { name: true } } } },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!student) return null;

  const group = student.memberships[0]?.group ?? null;
  // Prefer the active application. Otherwise show the most recent outcome.
  const application = group
    ? (group.applications.find((a) =>
        ACTIVE_APPLICATION_STATUSES.includes(a.status),
      ) ?? group.applications[0] ?? null)
    : null;

  // Return a narrow object so other members' academic data stays on the server.
  return {
    name: user.name,
    studentCode: student.studentCode,
    department: student.department,
    cgpa: student.cgpa,
    completedCredits: student.completedCredits,
    progress: getCreditProgress(student.completedCredits),
    group: group && {
      name: group.name,
      memberCount: group.members.length,
      requiredSize: ACADEMIC_RULES.requiredGroupSize,
      completion: getCompletion(group.members.map((m) => m.student.completedCredits)),
      allocationStatus: group.allocationStatus,
      members: group.members.map((m) => ({
        key: m.id,
        name: m.student.user.name,
        isLeader: m.role === "LEADER",
        isYou: m.studentId === student.id,
      })),
    },
    application: application && {
      status: application.status,
      proposedTopic: application.proposedTopic,
      facultyName: application.faculty.user.name,
    },
  };
}
