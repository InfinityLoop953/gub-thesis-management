"use client";

import { useActionState, useState } from "react";
import type { PeriodFormState } from "@/actions/academic-periods";
import { authInputClass, authSubmitClass } from "@/components/auth/form-styles";
import { SEMESTER_LABELS } from "@/lib/academic-periods/schedule";

const DATE_FIELDS = [
  ["teamFormationOpensAt", "Team formation opens"],
  ["teamFormationClosesAt", "Team formation closes"],
  ["teamReorganizationDeadlineAt", "Team reorganization deadline"],
  ["proposalSubmissionOpensAt", "Proposal submission opens"],
  ["proposalSubmissionClosesAt", "Proposal submission closes"],
] as const;

type FormAction = (state: PeriodFormState, formData: FormData) => Promise<PeriodFormState>;
export type PeriodFormValues = Record<"semester" | "academicYear" | (typeof DATE_FIELDS)[number][0], string>;

export function AcademicPeriodForm({ action, initialValues, current = false }: {
  action: FormAction;
  initialValues: PeriodFormValues;
  current?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [values, setValues] = useState(initialValues);
  const [dismissed, setDismissed] = useState<PeriodFormState["confirmation"]>();
  const confirmation = dismissed === state.confirmation ? undefined : state.confirmation;

  function update(field: keyof PeriodFormValues, value: string) {
    setValues((previous) => ({ ...previous, [field]: value }));
    setDismissed(state.confirmation);
  }

  function fieldError(field: keyof PeriodFormValues) {
    const error = state.errors?.[field];
    return error && <p id={`${field}-error`} className="text-sm text-danger">{error}</p>;
  }

  function errorAttributes(field: keyof PeriodFormValues) {
    return state.errors?.[field] ? { "aria-invalid": true, "aria-describedby": `${field}-error` } : {};
  }

  return (
    <form action={formAction} aria-busy={pending} className="space-y-5">
      {state.message && <p role="alert" className="text-sm text-danger">{state.message}</p>}
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 font-medium">Period identity</legend>
        {current ? (
          <>
            <input type="hidden" name="semester" value={values.semester} />
            <input type="hidden" name="academicYear" value={values.academicYear} />
            <p className="text-sm text-muted sm:col-span-2">The semester and academic year are fixed after publication.</p>
          </>
        ) : (
          <>
            <div className="space-y-1.5">
              <label htmlFor="semester" className="block text-sm font-medium">Semester</label>
              <select id="semester" name="semester" className={authInputClass} value={values.semester}
                onChange={(event) => update("semester", event.target.value)} required {...errorAttributes("semester")}>
                <option value="">Select a semester</option>
                {Object.entries(SEMESTER_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              {fieldError("semester")}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="academicYear" className="block text-sm font-medium">Academic year</label>
              <input id="academicYear" name="academicYear" inputMode="numeric" pattern="[1-9][0-9]{3}"
                maxLength={4} className={authInputClass} value={values.academicYear}
                onChange={(event) => update("academicYear", event.target.value)} required {...errorAttributes("academicYear")} />
              {fieldError("academicYear")}
            </div>
          </>
        )}
      </fieldset>
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 font-medium">Schedule (Asia/Dhaka)</legend>
        {!current && <p className="text-sm text-muted sm:col-span-2">You can save a draft with dates missing. Set all five dates and times before publishing.</p>}
        {DATE_FIELDS.map(([field, label]) => (
          <div key={field} className="min-w-0 space-y-1.5">
            <label htmlFor={field} className="block text-sm font-medium">{label}</label>
            <input id={field} name={field} type="datetime-local" className={authInputClass}
              min="1000-01-01T00:00" max="9999-12-31T23:59" value={values[field]} required={current}
              onChange={(event) => update(field, event.target.value)} {...errorAttributes(field)} />
            {fieldError(field)}
          </div>
        ))}
      </fieldset>
      {confirmation ? (
        <fieldset disabled={pending} className="space-y-3 rounded-md border border-border bg-background p-4">
          <legend className="px-1 font-medium">Confirm schedule changes</legend>
          <ul role="status" className="list-disc space-y-1 pl-5 text-sm">
            {confirmation.effects.map((effect) => <li key={effect}>{effect}</li>)}
          </ul>
          <label className="flex items-start gap-2 text-sm">
            <input key={confirmation.token} className="mt-0.5 size-4 accent-brand" type="checkbox"
              name="confirmSchedule" value={confirmation.token} required />
            I understand the immediate changes to the schedule.
          </label>
          <div className="flex flex-wrap items-center gap-4">
            <button className={`${authSubmitClass} sm:w-auto`}>Confirm and save</button>
            <button type="button" onClick={() => setDismissed(state.confirmation)}
              className="text-sm font-medium text-brand underline underline-offset-4">Cancel confirmation</button>
          </div>
        </fieldset>
      ) : (
        <button type="submit" disabled={pending}
          className={`${authSubmitClass} sm:w-auto`}>
          {pending ? "Saving…" : current ? "Save schedule" : "Save draft"}
        </button>
      )}
    </form>
  );
}

export function AcademicPeriodStatusForm({ action, operation, currentLabel }: {
  action: FormAction;
  operation: "publish" | "archive";
  currentLabel?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [review, setReview] = useState(false);
  const needsConfirmation = operation === "archive" || Boolean(currentLabel);
  const label = operation === "archive" ? "Archive current period" : "Publish draft";
  const errors = Object.values(state.errors ?? {});

  return (
    <form action={formAction} aria-busy={pending} className="space-y-3">
      {state.message && <div role="alert" className="space-y-2 text-sm text-danger">
        <p>{state.message}</p>
        {errors.length > 0 && <p>Review the dates and times in the schedule above.</p>}
      </div>}
      {needsConfirmation && !review ? (
        <button type="button" onClick={() => setReview(true)} className={`${authSubmitClass} sm:w-auto`}>{label}</button>
      ) : (
        <fieldset disabled={pending} className="space-y-3">
          {needsConfirmation ? (
            <>
              <p className="text-sm">
                {operation === "archive"
                  ? "Students will have no current schedule until another period is published. This period will remain in the archive."
                  : `${currentLabel} will be archived. Students will see this draft’s schedule as the current period.`}
              </p>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="confirmLifecycle" value="yes" required className="mt-0.5 size-4 accent-brand" />
                I understand the change to the current period.
              </label>
            </>
          ) : <p className="text-sm">Publish the saved schedule to make it visible to students.</p>}
          <div className="flex flex-wrap items-center gap-4">
            <button className={`${authSubmitClass} sm:w-auto`}>{needsConfirmation ? `Confirm ${operation === "archive" ? "archive" : "replacement"}` : label}</button>
            {needsConfirmation && <button type="button" onClick={() => setReview(false)}
              className="text-sm font-medium text-brand underline underline-offset-4">Cancel</button>}
          </div>
        </fieldset>
      )}
    </form>
  );
}
