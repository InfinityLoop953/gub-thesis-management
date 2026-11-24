import type { ApplicationStatus } from "../generated/prisma/enums";

export const ACADEMIC_RULES = {
  minEligibleCredits: 105,
  requiredGroupSize: 3,
} as const;

export const ACTIVE_APPLICATION_STATUSES: readonly ApplicationStatus[] = [
  "PENDING",
  "UNDER_REVIEW",
  "ACCEPTED",
];

export const APPLICATION_RULES = {
  // MVP assumption, not university policy: only the active group leader submits.
  leaderOnlySubmission: true,
  fields: {
    researchInterests: { label: "Research interests", min: 10, max: 300, required: true },
    groupSkills: { label: "Group skills and experience", min: 20, max: 1000, required: true },
    motivation: { label: "Motivation", min: 30, max: 1000, required: true },
    proposedTopic: { label: "Proposed thesis idea", min: 10, max: 300, required: false },
  },
} as const;

// Assumed campus time zone for displaying dates. Change here if needed.
export const DISPLAY_TIME_ZONE = "Asia/Dhaka";
