export type AcademicProfile = {
  department: string | null;
  completedCredits: number | null;
  cgpa: number | null;
};

export type EligibilityPolicy = {
  minCredits: number;
  minCreditsEnabled: boolean;
  minCgpa: number;
  minCgpaEnabled: boolean;
};

export const MAX_COMPLETED_CREDITS = 2_147_483_647;

export function isValidCreditAmount(value: number) {
  return Number.isInteger(value) && value >= 0 && value <= MAX_COMPLETED_CREDITS;
}

export function isValidCgpaThreshold(value: number) {
  return value >= 0 && value <= 4 && Number(value.toFixed(2)) === value;
}

function getCreditProgress(completedCredits: number, required: number) {
  return {
    required,
    remaining: Math.max(0, required - completedCredits),
    percent: completedCredits >= required ? 100 : Math.floor((completedCredits / required) * 100),
  };
}

export function evaluateAcademicEligibility(profile: AcademicProfile, policy: EligibilityPolicy | null) {
  const { department, completedCredits, cgpa } = profile;
  if (!department?.trim() || completedCredits === null || !isValidCreditAmount(completedCredits) ||
      cgpa === null || !(cgpa >= 0 && cgpa <= 4)) {
    return { status: "incomplete" } as const;
  }
  if (!policy) return { status: "unavailable" } as const;

  const credits = policy.minCreditsEnabled ? getCreditProgress(completedCredits, policy.minCredits) : null;
  const cgpaMinimum = policy.minCgpaEnabled ? policy.minCgpa : null;
  const belowCgpa = cgpaMinimum !== null && cgpa < cgpaMinimum;
  const eligible = (credits?.remaining ?? 0) === 0 && !belowCgpa;
  return { status: eligible ? "eligible" as const : "ineligible" as const, credits, cgpaMinimum, belowCgpa };
}
