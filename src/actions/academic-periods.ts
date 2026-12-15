"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  archiveCurrentAcademicPeriod, createAcademicPeriod, getCurrentPeriodSelection,
  publishAcademicPeriod, updateAcademicPeriod,
} from "@/lib/academic-periods/periods";
import { SCHEDULE_FIELDS, type PeriodErrors, type PeriodInput } from "@/lib/academic-periods/schedule";
import { requireRole } from "@/lib/auth/dal";

export type PeriodFormState = {
  message?: string;
  errors?: PeriodErrors;
  confirmation?: { token: string; effects: readonly string[] };
};

type EditTarget = { id: string; updatedAt: number };
type Selection = Awaited<ReturnType<typeof getCurrentPeriodSelection>>;

const PATH = "/admin/academic-periods";
const FAILURE_MESSAGES = {
  NOT_FOUND: "This academic period could not be found.",
  STALE: "An academic period changed after you opened this page. Reload the page and review the latest details.",
  INVALID_STATUS: "This action is unavailable for the period’s current status.",
  IMMUTABLE_IDENTITY: "The semester and academic year are fixed after publication.",
  DUPLICATE: "An academic period already exists for this semester and year.",
  BUSY: "Another change is in progress. Review the latest details and try again.",
} as const;

function validTarget(target: EditTarget) {
  return /^[a-z0-9]{20,40}$/.test(target.id) && Number.isSafeInteger(target.updatedAt);
}

function refreshPeriods(id?: string) {
  revalidatePath(PATH);
  if (id) revalidatePath(`${PATH}/${id}/edit`);
  revalidatePath("/student/dashboard");
}

export async function saveAcademicPeriod(
  target: EditTarget | null,
  _previous: PeriodFormState,
  formData: FormData,
): Promise<PeriodFormState> {
  await requireRole("ADMIN");
  if (target && !validTarget(target)) return { message: FAILURE_MESSAGES.NOT_FOUND };
  const fields = ["academicYear", "semester", ...SCHEDULE_FIELDS] as const;
  if (fields.some((field) => formData.getAll(field).length !== 1)) {
    return { message: "Submit one value for each field." };
  }

  const input: PeriodInput = {
    academicYear: formData.get("academicYear"),
    semester: formData.get("semester"),
  };
  for (const field of SCHEDULE_FIELDS) {
    const value = formData.get(field);
    input[field] = typeof value === "string" ? value : false;
  }
  const confirmation = formData.get("confirmSchedule");
  const confirmed = typeof confirmation === "string" ? confirmation : undefined;

  let result;
  try {
    result = target
      ? await updateAcademicPeriod(target.id, target.updatedAt, input, confirmed)
      : await createAcademicPeriod(input);
  } catch {
    return { message: "The academic period could not be saved. Please try again." };
  }
  if (!result.ok) {
    if (result.code === "INVALID_INPUT") return { message: "Review the highlighted fields.", errors: result.errors };
    if (result.code === "CONFIRM_SCHEDULE") {
      return { confirmation: { token: result.token, effects: result.effects } };
    }
    return { message: FAILURE_MESSAGES[result.code] };
  }

  refreshPeriods(result.period.id);
  redirect(`${PATH}/${result.period.id}/edit?result=${target ? "saved" : "created"}`);
}

export async function changeAcademicPeriodStatus(
  operation: "publish" | "archive",
  target: EditTarget,
  expected: Selection,
  _previous: PeriodFormState,
  formData: FormData,
): Promise<PeriodFormState> {
  await requireRole("ADMIN");
  if (!validTarget(target)) return { message: FAILURE_MESSAGES.NOT_FOUND };
  if (operation !== "publish" && operation !== "archive") return { message: FAILURE_MESSAGES.INVALID_STATUS };
  if (operation === "archive" &&
      (expected.current?.id !== target.id || expected.current.updatedAt !== target.updatedAt)) {
    return { message: FAILURE_MESSAGES.STALE };
  }
  if ((operation === "archive" || expected.current) && formData.get("confirmLifecycle") !== "yes") {
    return { message: "Confirm the change before continuing." };
  }

  let result;
  try {
    result = operation === "publish"
      ? await publishAcademicPeriod(target.id, target.updatedAt, expected)
      : await archiveCurrentAcademicPeriod(expected);
  } catch {
    return { message: "The academic period status could not be changed. Please try again." };
  }
  if (!result.ok) {
    if (result.code === "INVALID_INPUT") {
      return { message: "Save a complete, valid schedule before publishing.", errors: result.errors };
    }
    return { message: FAILURE_MESSAGES[result.code] };
  }

  refreshPeriods(target.id);
  if (expected.current && expected.current.id !== target.id) refreshPeriods(expected.current.id);
  redirect(`${PATH}?result=${operation === "archive" ? "archived" : "published"}`);
}
