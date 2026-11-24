import "server-only";

import { ACTIVE_APPLICATION_STATUSES } from "@/config/academic";
import type { SelectionMethod } from "@/generated/prisma/enums";
import { requireRole } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";
import {
  evaluateForFaculty,
  evaluateGroupReadiness,
  getAvailability,
  getRemainingCapacity,
  matchesFacultySearch,
  type ApplicantContext,
  type Availability,
  type RequirementCheck,
} from "@/lib/supervisors/requirements";

const MAX_QUERY_LENGTH = 80;

export type FacultyDirectoryEntry = {
  id: string;
  name: string;
  designation: string;
  department: string;
  researchInterests: string[];
  selectionMethod: SelectionMethod;
  minCgpa: number | null;
  capacity: number;
  remainingCapacity: number;
  availability: Availability;
  meetsRequirements: boolean;
  checks: RequirementCheck[];
};

export type FacultyDirectoryData = {
  query: string;
  totalFaculty: number;
  groupName: string | null;
  readiness: { meetsRequirements: boolean; checks: RequirementCheck[] };
  faculty: FacultyDirectoryEntry[];
};

function toInterests(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim() !== "");
}

function normalizeQuery(value: string | undefined) {
  return (value ?? "").trim().replace(/\s+/g, " ").slice(0, MAX_QUERY_LENGTH);
}

// Takes no student ID: the applicant always comes from the verified session.
export async function getFacultyDirectory(
  rawQuery: string | undefined,
): Promise<FacultyDirectoryData | null> {
  const user = await requireRole("STUDENT");
  const query = normalizeQuery(rawQuery);

  const student = await prisma.student.findUnique({
    where: { userId: user.id },
    select: {
      cgpa: true,
      completedCredits: true,
      memberships: {
        where: { status: "ACTIVE", group: { status: { not: "DISBANDED" } } },
        take: 1,
        select: {
          group: {
            select: {
              name: true,
              members: {
                where: { status: "ACTIVE" },
                select: {
                  student: { select: { cgpa: true, completedCredits: true } },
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

  const records = await prisma.faculty.findMany({
    orderBy: { user: { name: "asc" } },
    select: {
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
          applications: {
            where: { status: "ACCEPTED", group: { status: { not: "DISBANDED" } } },
          },
        },
      },
    },
  });

  const group = student.memberships[0]?.group ?? null;
  const context: ApplicantContext = {
    viewer: { cgpa: student.cgpa, completedCredits: student.completedCredits },
    members:
      group?.members.map((m) => ({
        cgpa: m.student.cgpa,
        completedCredits: m.student.completedCredits,
      })) ?? null,
    activeApplication: group?.applications[0] ?? null,
  };

  const faculty = records.flatMap((record): FacultyDirectoryEntry[] => {
    const researchInterests = toInterests(record.researchInterests);
    if (!matchesFacultySearch(query, record.user.name, researchInterests)) return [];

    const rules = {
      id: record.id,
      isActive: record.user.isActive,
      selectionMethod: record.selectionMethod,
      minCgpa: record.minCgpa,
      capacity: record.maxSupervisionCapacity,
      acceptedCount: record._count.applications,
    };
    return [
      {
        id: record.id,
        name: record.user.name,
        designation: record.designation,
        department: record.department,
        researchInterests,
        selectionMethod: record.selectionMethod,
        minCgpa: record.selectionMethod === "MINIMUM_CGPA" ? record.minCgpa : null,
        capacity: rules.capacity,
        remainingCapacity: getRemainingCapacity(rules.capacity, rules.acceptedCount),
        availability: getAvailability(rules),
        ...evaluateForFaculty(context, rules),
      },
    ];
  });

  // Only derived results leave this function, never groupmates' academic values.
  return {
    query,
    totalFaculty: records.length,
    groupName: group?.name ?? null,
    readiness: evaluateGroupReadiness(context),
    faculty,
  };
}
