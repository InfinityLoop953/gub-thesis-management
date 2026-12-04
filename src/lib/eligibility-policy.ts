import type { PrismaClient } from "../generated/prisma/client";
import { isValidCgpaThreshold, isValidCreditAmount, type EligibilityPolicy } from "./eligibility";

export const ELIGIBILITY_POLICY_ID = 1;

// Accept a transaction client so submission can read the same database snapshot.
export async function readEligibilityPolicy(
  db: Pick<PrismaClient, "eligibilityPolicy">,
): Promise<EligibilityPolicy | null> {
  const policy = await db.eligibilityPolicy.findUnique({
    where: { id: ELIGIBILITY_POLICY_ID },
    select: { minCredits: true, minCreditsEnabled: true, minCgpa: true, minCgpaEnabled: true },
  });
  if (!policy || !isValidCreditAmount(policy.minCredits) || !isValidCgpaThreshold(policy.minCgpa) ||
      typeof policy.minCreditsEnabled !== "boolean" || typeof policy.minCgpaEnabled !== "boolean") return null;
  return policy;
}
