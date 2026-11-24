"use client";

import { useActionState } from "react";
import { submitApplication, type ApplicationFormState } from "@/actions/applications";
import { APPLICATION_RULES } from "@/config/academic";
import type { ApplicationField } from "@/lib/applications/validation";

const initialState: ApplicationFormState = {};

const FIELD_HELP: Record<ApplicationField, string> = {
  researchInterests: "Research areas your group wants to work in.",
  groupSkills: "Relevant courses, tools, projects or experience in your group.",
  motivation: "Why your group wants to work with this supervisor.",
  proposedTopic: "Optional. A short description of a possible thesis idea.",
};

const FIELDS: ApplicationField[] = ["researchInterests", "groupSkills", "motivation", "proposedTopic"];

const inputClass =
  "w-full rounded-md border bg-white px-3 py-2.5 text-base outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20";

export function ApplicationForm({ facultyId }: { facultyId: string }) {
  const [state, formAction, pending] = useActionState(submitApplication, initialState);
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-5" noValidate>
      <input type="hidden" name="facultyId" value={facultyId} />

      {state.message ? (
        <div role="alert" className="rounded-md border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          <p className="font-medium">{state.message}</p>
          {state.reasons?.length ? (
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
              {state.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {FIELDS.map((field) => {
        const rule = APPLICATION_RULES.fields[field];
        const error = errors[field];
        const helpId = `${field}-help`;
        const errorId = `${field}-error`;
        return (
          <div key={field} className="space-y-1.5">
            <label htmlFor={field} className="block text-sm font-medium">
              {rule.label}
              {rule.required ? null : <span className="font-normal text-muted"> (optional)</span>}
            </label>
            <textarea
              id={field}
              name={field}
              rows={field === "researchInterests" || field === "proposedTopic" ? 2 : 4}
              maxLength={rule.max}
              required={rule.required}
              defaultValue={state.values?.[field]}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${errorId} ${helpId}` : helpId}
              className={`${inputClass} ${error ? "border-danger" : "border-border"}`}
            />
            {error ? (
              <p id={errorId} className="text-sm text-danger">
                {error}
              </p>
            ) : null}
            <p id={helpId} className="text-xs text-muted">
              {FIELD_HELP[field]} {rule.min}–{rule.max} characters.
            </p>
          </div>
        );
      })}

      <div className="rounded-md border border-border bg-background px-4 py-3">
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="confirm"
            value="yes"
            required
            aria-invalid={errors.confirm ? true : undefined}
            aria-describedby={errors.confirm ? "confirm-error" : undefined}
            className="mt-0.5 size-4 accent-brand"
          />
          <span>
            I confirm that my group has agreed to submit this application. I understand that
            submitting does not guarantee selection, and that my group can have only one
            active application at a time.
          </span>
        </label>
        {errors.confirm ? (
          <p id="confirm-error" className="mt-2 text-sm text-danger">
            {errors.confirm}
          </p>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-brand px-4 py-2.5 font-medium text-white transition hover:bg-brand-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-70 sm:w-auto"
      >
        {pending ? "Submitting application…" : "Submit application"}
      </button>
    </form>
  );
}
