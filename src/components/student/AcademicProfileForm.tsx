"use client";

import { useActionState } from "react";
import { saveStudentProfile, type ProfileState } from "@/actions/student-profile";
import { authInputClass, authSubmitClass } from "@/components/auth/form-styles";

const fields = [
  { name: "department", label: "Department", type: "text", maxLength: 120 },
  { name: "completedCredits", label: "Completed credits", type: "number", min: 0, step: 1 },
  { name: "cgpa", label: "CGPA", type: "number", min: 0, max: 4, step: 0.01 },
] as const;

export function AcademicProfileForm({ initialValues }: { initialValues: ProfileState["values"] }) {
  const [state, formAction, pending] = useActionState(saveStudentProfile, { values: initialValues });

  return (
    <form action={formAction} className="space-y-5" aria-busy={pending}>
      <p className="text-sm text-muted">
        Academic information is self-reported. Administrator approval verifies your account.
      </p>
      {state.message && (
        <p role={state.saved ? "status" : "alert"} className={state.saved ? "text-sm text-brand" : "text-sm text-danger"}>
          {state.message}
        </p>
      )}
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        {fields.map(({ name, label, ...input }) => {
          const error = state.errors?.[name];
          return (
            <div key={name} className={name === "department" ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}>
              <label htmlFor={name} className="block text-sm font-medium">{label}</label>
              <input
                {...input}
                id={name}
                name={name}
                defaultValue={state.values[name]}
                required
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${name}-error` : undefined}
                className={authInputClass}
              />
              {error && <p id={`${name}-error`} role="alert" className="text-sm text-danger">{error}</p>}
            </div>
          );
        })}
      </fieldset>
      <button type="submit" disabled={pending} className={`${authSubmitClass} sm:w-auto`}>
        {pending ? "Saving…" : "Save academic profile"}
      </button>
    </form>
  );
}
