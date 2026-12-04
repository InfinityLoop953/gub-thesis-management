"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/dal";
import { isValidCgpaThreshold, isValidCreditAmount } from "@/lib/eligibility";
import { ELIGIBILITY_POLICY_ID } from "@/lib/eligibility-policy";
import { prisma } from "@/lib/prisma";

export type PolicyFormState = {
  values: {
    minCredits: string;
    minCreditsEnabled: boolean;
    minCgpa: string;
    minCgpaEnabled: boolean;
  };
  errors?: Partial<Record<"minCredits" | "minCgpa", string>>;
  saved?: boolean;
  message?: string;
};

function readNumberText(input: FormDataEntryValue | null) {
  return typeof input === "string" ? input.trim() : "";
}

export async function saveEligibilityPolicy(
  _previous: PolicyFormState,
  formData: FormData,
): Promise<PolicyFormState> {
  await requireRole("ADMIN");
  const creditText = readNumberText(formData.get("minCredits"));
  const cgpaText = readNumberText(formData.get("minCgpa"));
  const creditsEnabled = formData.get("minCreditsEnabled");
  const cgpaEnabled = formData.get("minCgpaEnabled");
  const values = {
    minCredits: creditText.slice(0, 32),
    minCgpa: cgpaText.slice(0, 32),
    minCreditsEnabled: creditsEnabled === "on",
    minCgpaEnabled: cgpaEnabled === "on",
  };
  const errors: NonNullable<PolicyFormState["errors"]> = {};
  const minCredits = Number(creditText);
  const minCgpa = Number(cgpaText);
  if (!/^\d+$/.test(creditText) || !isValidCreditAmount(minCredits)) {
    errors.minCredits = "Enter a non-negative whole number within the supported credit range.";
  }
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(cgpaText) || !isValidCgpaThreshold(minCgpa)) {
    errors.minCgpa = "Enter a CGPA from 0.00 to 4.00 with up to two decimal places.";
  }
  if ([creditsEnabled, cgpaEnabled].some((value) => value !== null && value !== "on") ||
      formData.getAll("minCreditsEnabled").length > 1 || formData.getAll("minCgpaEnabled").length > 1) {
    return { values, errors, message: "Invalid criterion selection. Review the settings and try again." };
  }
  if (Object.keys(errors).length) return { values, errors };

  const data = { minCredits, minCgpa, minCreditsEnabled: values.minCreditsEnabled, minCgpaEnabled: values.minCgpaEnabled };
  try {
    await prisma.eligibilityPolicy.upsert({
      where: { id: ELIGIBILITY_POLICY_ID },
      create: { id: ELIGIBILITY_POLICY_ID, ...data },
      update: data,
    });
  } catch {
    return { values, message: "The eligibility policy could not be saved. Please try again." };
  }

  revalidatePath("/admin/eligibility");
  revalidatePath("/student/dashboard");
  revalidatePath("/student/faculty");
  revalidatePath("/student/applications/new");
  return {
    saved: true,
    message: "Thesis eligibility policy saved.",
    values: { ...values, minCredits: String(minCredits), minCgpa: minCgpa.toFixed(2) },
  };
}
