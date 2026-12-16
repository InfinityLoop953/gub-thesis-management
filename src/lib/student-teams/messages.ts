import type { TeamFailureCode } from "./operations";

export const TEAM_MESSAGES: Record<TeamFailureCode, string> = {
  CLEARANCE: "You need Administrator clearance before joining or creating another thesis team.",
  FORBIDDEN: "Only authorized students or the current team leader can do this.",
  UNAVAILABLE: "This student, invitation or team is unavailable for this action.",
  PERIOD_CHANGED: "This action requires a current academic period matching the team.",
  WINDOW_CLOSED: "The applicable window is closed or this student cannot join during reorganization.",
  ALREADY_MEMBER: "You already have an active membership. Leave your current team first if changes are allowed.",
  INELIGIBLE: "The current academic eligibility requirements must be met.",
  FULL: "This team has reached its three-member capacity.",
  LOCKED: "Application history or supervisor allocation protects this team's roster.",
  DUPLICATE: "An invitation or membership already exists. Check the current team and invitations.",
  STALE: "This invitation or membership has changed. Check the updated information.",
  TRANSFER_REQUIRED: "Transfer leadership before leaving a team with other members.",
  NOT_SOLO: "Only the leader of a solo team can dissolve it.",
  BUSY: "Another update is in progress. Check the current information and try again.",
};
