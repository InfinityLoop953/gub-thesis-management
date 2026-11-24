"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/dal";
import { submitSupervisorApplication, type SubmitFailure } from "@/lib/applications/submit";
import {
  validateApplicationForm,
  type ApplicationFieldErrors,
  type ApplicationValues,
} from "@/lib/applications/validation";

export type ApplicationFormState = {
  message?: string;
  reasons?: string[];
  fieldErrors?: ApplicationFieldErrors;
  values?: ApplicationValues;
};

const FAILURE_MESSAGES: Record<SubmitFailure, string> = {
  NO_PROFILE: "Your academic profile could not be found.",
  FACULTY_NOT_FOUND: "This supervisor could not be found.",
  NOT_ELIGIBLE: "Your group cannot apply to this supervisor right now.",
  NOT_LEADER: "Your application was not submitted.",
  DUPLICATE: "Your group already has an active application.",
  BUSY: "The system is busy. Please try again.",
  UNKNOWN: "Your application could not be submitted. Please try again.",
};

export async function submitApplication(
  _previous: ApplicationFormState,
  formData: FormData,
): Promise<ApplicationFormState> {
  // The student comes from the session. Any IDs in the form other than the
  // chosen supervisor are ignored.
  const user = await requireRole("STUDENT");
  const facultyValue = formData.get("facultyId");
  const facultyId = typeof facultyValue === "string" ? facultyValue : "";

  const validation = validateApplicationForm(formData);
  if (!validation.ok) {
    return {
      message: "Please correct the highlighted fields.",
      fieldErrors: validation.fieldErrors,
      values: validation.values,
    };
  }

  const result = await submitSupervisorApplication(user.id, facultyId, validation.data);
  if (!result.ok) {
    return {
      message: FAILURE_MESSAGES[result.code],
      reasons: result.reasons,
      values: validation.values,
    };
  }
  redirect("/student/applications?submitted=1");
}
