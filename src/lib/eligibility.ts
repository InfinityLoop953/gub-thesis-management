import { ACADEMIC_RULES } from "../config/academic";

export type AcademicProfile = {
  department: string | null;
  completedCredits: number | null;
  cgpa: number | null;
};

export function hasCompleteAcademicProfile(
  profile: AcademicProfile,
): profile is { department: string; completedCredits: number; cgpa: number } {
  return Boolean(profile.department?.trim()) &&
    profile.completedCredits !== null && profile.cgpa !== null;
}

export function isCreditEligible(completedCredits: number | null): boolean {
  return completedCredits !== null && completedCredits >= ACADEMIC_RULES.minEligibleCredits;
}

export function getCreditProgress(completedCredits: number) {
  const required = ACADEMIC_RULES.minEligibleCredits;
  return {
    required,
    remaining: Math.max(0, required - completedCredits),
    // Rounded down so a student just short of the threshold never shows 100%.
    percent: Math.min(100, Math.max(0, Math.floor((completedCredits / required) * 100))),
    isEligible: isCreditEligible(completedCredits),
  };
}
