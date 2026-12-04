"use client";

import { useActionState } from "react";
import { saveEligibilityPolicy, type PolicyFormState } from "@/actions/eligibility-policy";
import { authInputClass, authSubmitClass } from "@/components/auth/form-styles";
import { MAX_COMPLETED_CREDITS } from "@/lib/eligibility";

const criteria = [
  { field: "minCredits", enabled: "minCreditsEnabled", label: "Minimum completed credits", max: MAX_COMPLETED_CREDITS, step: 1 },
  { field: "minCgpa", enabled: "minCgpaEnabled", label: "Minimum CGPA", max: 4, step: 0.01 },
] as const;

export function EligibilityPolicyForm({ initialValues }: { initialValues: PolicyFormState["values"] }) {
  const [state, formAction, pending] = useActionState(saveEligibilityPolicy, { values: initialValues });

  return (
    <form action={formAction} className="space-y-5" aria-busy={pending}>
      {state.message && (
        <p role={state.saved ? "status" : "alert"} className={state.saved ? "text-sm text-brand" : "text-sm text-danger"}>
          {state.message}
        </p>
      )}
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        {criteria.map(({ field, enabled, label, max, step }) => {
          const error = state.errors?.[field];
          return (
            <div key={field} className="space-y-3 rounded-md border border-border p-4">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input name={enabled} type="checkbox" defaultChecked={state.values[enabled]} className="size-4 accent-brand" />
                Enforce {label.toLowerCase()}
              </label>
              <div className="space-y-1.5">
                <label htmlFor={field} className="block text-sm font-medium">{label}</label>
                <input
                  id={field}
                  name={field}
                  type="number"
                  min={0}
                  max={max}
                  step={step}
                  required
                  defaultValue={state.values[field]}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${field}-error` : undefined}
                  className={authInputClass}
                />
                {error && <p id={`${field}-error`} role="alert" className="text-sm text-danger">{error}</p>}
              </div>
            </div>
          );
        })}
      </fieldset>
      <button type="submit" disabled={pending} className={`${authSubmitClass} sm:w-auto`}>
        {pending ? "Saving…" : "Save eligibility policy"}
      </button>
    </form>
  );
}
