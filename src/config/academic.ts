import type { ApplicationStatus } from "../generated/prisma/enums";

export const ACADEMIC_RULES = {
  minEligibleCredits: 105,
  requiredGroupSize: 3,
} as const;

export const ACTIVE_APPLICATION_STATUSES: readonly ApplicationStatus[] = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "ACCEPTED",
];
