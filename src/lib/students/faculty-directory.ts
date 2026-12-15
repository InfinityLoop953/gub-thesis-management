import "server-only";

import type { SelectionMethod } from "@/generated/prisma/enums";
import {
  facultyRulesSelect,
  LEADER_ONLY_MESSAGE,
  loadApplicant,
  toFacultyRules,
  toInterests,
} from "@/lib/applications/applicant";
import { requireRole } from "@/lib/auth/dal";
import { readEligibilityPolicy } from "@/lib/eligibility-policy";
import { prisma } from "@/lib/prisma";
import {
  evaluateForFaculty,
  evaluateGroupReadiness,
  getAvailability,
  getRemainingCapacity,
  matchesFacultySearch,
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
  canApply: boolean;
  checks: RequirementCheck[];
};

export type FacultyDirectoryData = {
  query: string;
  totalFaculty: number;
  groupName: string | null;
  readiness: { meetsRequirements: boolean; checks: RequirementCheck[] };
  permissionNote: string | null;
  faculty: FacultyDirectoryEntry[];
};

function normalizeQuery(value: string | undefined) {
  return (value ?? "").trim().replace(/\s+/g, " ").slice(0, MAX_QUERY_LENGTH);
}

// Takes no student ID: the applicant always comes from the verified session.
export async function getFacultyDirectory(
  rawQuery: string | undefined,
): Promise<FacultyDirectoryData | null> {
  const user = await requireRole("STUDENT");
  const query = normalizeQuery(rawQuery);

  const applicant = await loadApplicant(prisma, user.id);
  if (!applicant) return null;

  const [records, policy] = await Promise.all([
    prisma.faculty.findMany({
      orderBy: { user: { name: "asc" } },
      select: facultyRulesSelect,
    }),
    readEligibilityPolicy(prisma),
  ]);

  const faculty = records.flatMap((record): FacultyDirectoryEntry[] => {
    const researchInterests = toInterests(record.researchInterests);
    if (!matchesFacultySearch(query, record.user.name, researchInterests)) return [];

    const rules = toFacultyRules(record);
    const evaluation = evaluateForFaculty(applicant.context, rules, policy);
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
        ...evaluation,
        canApply: evaluation.meetsRequirements && applicant.canSubmit,
      },
    ];
  });

  // Only derived results leave this function, never groupmates' academic values.
  return {
    query,
    totalFaculty: records.length,
    groupName: applicant.group?.name ?? null,
    readiness: evaluateGroupReadiness(applicant.context, policy),
    permissionNote: applicant.group && !applicant.context.isManagedTeam && !applicant.canSubmit ? LEADER_ONLY_MESSAGE : null,
    faculty,
  };
}
