"use client";

import { useActionState } from "react";
import { registerStudent, type RegistrationState } from "@/actions/registration";
import { authInputClass, authSubmitClass } from "./form-styles";

const initialState: RegistrationState = {};

const fields = [
  { name: "name", label: "Full name", type: "text", autoComplete: "name", maxLength: 120 },
  { name: "studentCode", label: "Student ID", type: "text", autoComplete: "off", maxLength: 30 },
  { name: "email", label: "Email address", type: "email", autoComplete: "email", maxLength: 254 },
  { name: "phone", label: "Phone number", type: "tel", autoComplete: "tel", maxLength: 40 },
  { name: "password", label: "Password", type: "password", autoComplete: "new-password", maxLength: 72 },
  { name: "confirmPassword", label: "Confirm password", type: "password", autoComplete: "new-password", maxLength: 72 },
] as const;

export function RegisterForm() {
  const [state, formAction, pending] = useActionState(registerStudent, initialState);

  if (state.success) {
    return (
      <div role="status" className="rounded-md border border-brand/25 bg-brand/10 p-4 text-sm">
        <p className="font-semibold">Registration submitted</p>
        <p className="mt-1">Your account is pending Administrator verification. You can sign in after approval.</p>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-5" aria-busy={pending}>
      {state.message && (
        <p role="alert" className="rounded-md border border-danger/30 bg-danger/5 px-3 py-2.5 text-sm text-danger">
          {state.message}
        </p>
      )}
      <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
        {fields.map(({ name, label, type, autoComplete, maxLength }) => {
          const error = state.fieldErrors?.[name];
          const value = name === "password" || name === "confirmPassword" ? undefined : state.values?.[name];
          const description = error ? `${name}-error` : name === "password" ? "password-hint" : undefined;
          return (
            <div key={name} className="min-w-0 space-y-1.5">
              <label htmlFor={name} className="block text-sm font-medium">{label}</label>
              <input
                id={name}
                name={name}
                type={type}
                autoComplete={autoComplete}
                maxLength={maxLength}
                defaultValue={value}
                required
                aria-invalid={error ? true : undefined}
                aria-describedby={description}
                className={authInputClass}
              />
              {error ? (
                <p id={`${name}-error`} role="alert" className="text-sm text-danger">{error}</p>
              ) : name === "password" ? (
                <p id="password-hint" className="text-sm text-muted">Use at least 12 characters.</p>
              ) : null}
            </div>
          );
        })}
      </fieldset>
      <button type="submit" disabled={pending} className={authSubmitClass}>
        {pending ? "Submitting registration…" : "Create student account"}
      </button>
    </form>
  );
}
