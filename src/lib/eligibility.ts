import { ACADEMIC_RULES } from "../config/academic";

export function isCreditEligible(completedCredits: number): boolean {
  return completedCredits >= ACADEMIC_RULES.minEligibleCredits;
}
