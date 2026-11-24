import { ACADEMIC_RULES } from "../config/academic";

export function isCreditEligible(completedCredits: number): boolean {
  return completedCredits >= ACADEMIC_RULES.minEligibleCredits;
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
