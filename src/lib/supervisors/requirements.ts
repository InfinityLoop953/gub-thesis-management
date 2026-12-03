import { ACADEMIC_RULES } from "../../config/academic";
import type {
  ApplicationStatus,
  SelectionMethod,
} from "../../generated/prisma/enums";
import { getCreditProgress, hasCompleteAcademicProfile, isCreditEligible, type AcademicProfile } from "../eligibility";

export type Availability = "AVAILABLE" | "FULL" | "UNAVAILABLE";
export type CheckOutcome = "met" | "not_met" | "not_applicable";

export type RequirementCheck = {
  key: string;
  label: string;
  outcome: CheckOutcome;
  detail: string;
};

export type ApplicantContext = {
  viewer: AcademicProfile;
  // null means the student has no active thesis group.
  members: AcademicProfile[] | null;
  activeApplication: { facultyId: string; status: ApplicationStatus } | null;
};

export type FacultyRules = {
  id: string;
  isActive: boolean;
  selectionMethod: SelectionMethod;
  minCgpa: number;
  capacity: number;
  acceptedCount: number;
};

export function getRemainingCapacity(capacity: number, acceptedCount: number) {
  return Math.max(0, capacity - acceptedCount);
}

export function getAvailability(faculty: FacultyRules): Availability {
  if (!faculty.isActive || faculty.capacity <= 0) return "UNAVAILABLE";
  return getRemainingCapacity(faculty.capacity, faculty.acceptedCount) > 0
    ? "AVAILABLE"
    : "FULL";
}

// CGPA is recorded to two decimals, so compare in hundredths to avoid float error.
export function meetsMinimumCgpa(cgpa: number | null, minCgpa: number) {
  return cgpa !== null && Math.round(cgpa * 100) >= Math.round(minCgpa * 100);
}

export function matchesFacultySearch(
  query: string,
  name: string,
  researchInterests: string[],
) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  const searchable = [name, ...researchInterests].join(" ").toLowerCase();
  return terms.every((term) => searchable.includes(term));
}

function groupSizeCheck({ members }: ApplicantContext): RequirementCheck {
  const required = ACADEMIC_RULES.requiredGroupSize;
  const base = { key: "group", label: `Complete group of ${required}` };
  if (!members) {
    return { ...base, outcome: "not_met", detail: "You are not in an active thesis group." };
  }
  if (members.length !== required) {
    return {
      ...base,
      outcome: "not_met",
      detail: `Your group has ${members.length} of ${required} required members.`,
    };
  }
  return { ...base, outcome: "met", detail: `Your group has all ${required} members.` };
}

function creditCheck({ viewer, members }: ApplicantContext): RequirementCheck {
  const required = ACADEMIC_RULES.minEligibleCredits;
  const base = { key: "credits", label: `${required}-credit eligibility` };
  if (!hasCompleteAcademicProfile(viewer)) {
    return { ...base, outcome: "not_met", detail: "Your academic profile is incomplete." };
  }
  if (members?.some((member) => !hasCompleteAcademicProfile(member))) {
    return { ...base, outcome: "not_met", detail: "At least one group member has an incomplete academic profile." };
  }
  const { remaining } = getCreditProgress(viewer.completedCredits);
  if (remaining > 0) {
    return {
      ...base,
      outcome: "not_met",
      detail: `You need ${remaining} more ${remaining === 1 ? "credit" : "credits"}.`,
    };
  }
  if (members?.some((m) => !isCreditEligible(m.completedCredits))) {
    return {
      ...base,
      outcome: "not_met",
      detail: `At least one group member has not reached ${required} credits.`,
    };
  }
  return {
    ...base,
    outcome: "met",
    detail: members
      ? `All group members have reached ${required} credits.`
      : `You have reached ${required} credits.`,
  };
}

function activeApplicationCheck(
  { members, activeApplication }: ApplicantContext,
  facultyId?: string,
): RequirementCheck {
  const base = { key: "application", label: "No active application" };
  if (!members) {
    return { ...base, outcome: "not_applicable", detail: "Applies once you are in a group." };
  }
  if (!activeApplication) {
    return { ...base, outcome: "met", detail: "Your group has no active application." };
  }
  const target = activeApplication.facultyId === facultyId ? "this supervisor" : "a supervisor";
  return {
    ...base,
    outcome: "not_met",
    detail:
      activeApplication.status === "ACCEPTED"
        ? `Your group has already been accepted by ${target}.`
        : `Your group already has a pending application with ${target}.`,
  };
}

function availabilityChecks(faculty: FacultyRules): RequirementCheck[] {
  const availability = getAvailability(faculty);
  const remaining = getRemainingCapacity(faculty.capacity, faculty.acceptedCount);
  return [
    {
      key: "availability",
      label: "Supervisor availability",
      outcome: availability === "UNAVAILABLE" ? "not_met" : "met",
      detail:
        availability === "UNAVAILABLE"
          ? "This supervisor is not currently accepting groups."
          : "This supervisor is accepting groups.",
    },
    {
      key: "capacity",
      label: "Supervision capacity",
      outcome:
        availability === "UNAVAILABLE"
          ? "not_applicable"
          : availability === "FULL"
            ? "not_met"
            : "met",
      detail:
        availability === "UNAVAILABLE"
          ? "No supervision places are open."
          : availability === "FULL"
            ? `All ${faculty.capacity} supervision places are filled.`
            : `${remaining} of ${faculty.capacity} places remaining.`,
    },
  ];
}

// Every member is checked individually. Results never name a groupmate or value.
function cgpaCheck(
  { viewer, members }: ApplicantContext,
  faculty: FacultyRules,
): RequirementCheck {
  const base = { key: "cgpa", label: "Minimum CGPA" };
  if (faculty.selectionMethod !== "MINIMUM_CGPA") {
    return {
      ...base,
      outcome: "not_applicable",
      detail: "This supervisor does not use a minimum CGPA.",
    };
  }
  if (viewer.cgpa === null || members?.some((member) => member.cgpa === null)) {
    return { ...base, outcome: "not_met", detail: "A CGPA is missing from an academic profile." };
  }
  const min = faculty.minCgpa.toFixed(2);
  if (!meetsMinimumCgpa(viewer.cgpa, faculty.minCgpa)) {
    return { ...base, outcome: "not_met", detail: `Your CGPA is below ${min}.` };
  }
  if (members?.some((m) => !meetsMinimumCgpa(m.cgpa, faculty.minCgpa))) {
    return {
      ...base,
      outcome: "not_met",
      detail: `At least one group member is below ${min}.`,
    };
  }
  return {
    ...base,
    outcome: "met",
    detail: members
      ? `Every group member meets ${min}.`
      : `Your CGPA meets ${min}.`,
  };
}

const allPassed = (checks: RequirementCheck[]) =>
  checks.every((check) => check.outcome !== "not_met");

export function evaluateGroupReadiness(context: ApplicantContext) {
  const checks = [
    groupSizeCheck(context),
    creditCheck(context),
    activeApplicationCheck(context),
  ];
  return { meetsRequirements: allPassed(checks), checks };
}

export function evaluateForFaculty(context: ApplicantContext, faculty: FacultyRules) {
  const checks = [
    groupSizeCheck(context),
    creditCheck(context),
    activeApplicationCheck(context, faculty.id),
    ...availabilityChecks(faculty),
    cgpaCheck(context, faculty),
  ];
  return { meetsRequirements: allPassed(checks), checks };
}
