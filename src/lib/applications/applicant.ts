import "server-only";

import { ACTIVE_APPLICATION_STATUSES, APPLICATION_RULES } from "@/config/academic";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ApplicantContext, FacultyRules } from "@/lib/supervisors/requirements";
import { hasRevisedParticipation } from "@/lib/proposals/participation";
import { hasWithdrawalRestriction } from "@/lib/withdrawal-restrictions";

type Db = PrismaClient | Prisma.TransactionClient;

export type Applicant = {
  studentId: string;
  context: ApplicantContext;
  group: {
    id: string;
    name: string;
    members: { key: string; name: string; isLeader: boolean; isYou: boolean }[];
  } | null;
  canSubmit: boolean;
};

// Single source for the directory, the form and the submission transaction.
export async function loadApplicant(db: Db, userId: string): Promise<Applicant | null> {
  const student = await db.student.findUnique({
    where: { userId },
    select: {
      id: true,
      department: true,
      cgpa: true,
      completedCredits: true,
      memberships: {
        where: { status: "ACTIVE", group: { status: { not: "DISBANDED" } } },
        take: 1,
        select: {
          role: true,
          group: {
            select: {
              id: true,
              name: true,
              academicPeriodId: true,
              members: {
                where: { status: "ACTIVE" },
                orderBy: [{ role: "asc" }, { joinedAt: "asc" }, { id: "asc" }],
                select: {
                  id: true,
                  role: true,
                  studentId: true,
                  student: {
                    select: { department: true, cgpa: true, completedCredits: true, user: { select: { name: true } } },
                  },
                },
              },
              applications: {
                where: { status: { in: [...ACTIVE_APPLICATION_STATUSES] } },
                take: 1,
                select: { facultyId: true, status: true },
              },
            },
          },
        },
      },
    },
  });
  if (!student) return null;

  const membership = student.memberships[0];
  const group = membership?.group ?? null;
  const isManagedTeam = Boolean(group?.academicPeriodId);
  const isLeader = membership?.role === "LEADER";
  const studentIds = group?.members.map(member => member.studentId) ?? [student.id];

  return {
    studentId: student.id,
    context: {
      isManagedTeam,
      hasRevisedParticipation: !isManagedTeam && await hasRevisedParticipation(db, studentIds),
      needsWithdrawalClearance: !isManagedTeam && await hasWithdrawalRestriction(db, studentIds),
      viewer: {
        department: student.department,
        cgpa: student.cgpa,
        completedCredits: student.completedCredits,
      },
      members:
        group?.members.map((m) => ({
          department: m.student.department,
          cgpa: m.student.cgpa,
          completedCredits: m.student.completedCredits,
        })) ?? null,
      activeApplication: group?.applications[0] ?? null,
    },
    // Names and roles only. Groupmates' academic values stay in `context`.
    group: group && {
      id: group.id,
      name: group.name,
      members: group.members.map((m) => ({
        key: m.id,
        name: m.student.user.name,
        isLeader: m.role === "LEADER",
        isYou: m.studentId === student.id,
      })),
    },
    canSubmit: Boolean(group) && !isManagedTeam && (!APPLICATION_RULES.leaderOnlySubmission || isLeader),
  };
}

export const facultyRulesSelect = {
  id: true,
  designation: true,
  department: true,
  researchInterests: true,
  selectionMethod: true,
  minCgpa: true,
  maxSupervisionCapacity: true,
  user: { select: { name: true, isActive: true } },
  _count: {
    select: {
      // Pending applications do not consume capacity under the MVP rules.
      applications: {
        where: { status: "ACCEPTED", group: { status: { not: "DISBANDED" } } },
      },
    },
  },
} satisfies Prisma.FacultySelect;

export type FacultyRecord = Prisma.FacultyGetPayload<{ select: typeof facultyRulesSelect }>;

export function toFacultyRules(record: FacultyRecord): FacultyRules {
  return {
    id: record.id,
    isActive: record.user.isActive,
    selectionMethod: record.selectionMethod,
    minCgpa: record.minCgpa,
    capacity: record.maxSupervisionCapacity,
    acceptedCount: record._count.applications,
  };
}

export function toInterests(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim() !== "");
}

export const LEADER_ONLY_MESSAGE = "Only your group leader can submit supervisor applications.";
