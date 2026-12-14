"use client";

import { useActionState, useState, type ReactNode } from "react";
import type { OrganizationState } from "@/actions/research-cells";
import { authSubmitClass } from "@/components/auth/form-styles";

export function OrganizationForm({ action, label, intent, confirmation, children }: {
  action: (state: OrganizationState, form: FormData) => Promise<OrganizationState>;
  label: string;
  intent?: string;
  confirmation?: string;
  children?: ReactNode;
}) {
  const [state, dispatch, pending] = useActionState(action, null);
  const [checking, setChecking] = useState(false);
  return (
    <form action={dispatch} className="space-y-3">
      {intent && <input type="hidden" name="intent" value={intent} />}
      {children}
      <div className="flex flex-wrap items-center gap-3">
        {confirmation && !checking ? (
          <button type="button" disabled={pending} className={`${authSubmitClass} sm:w-auto`}
            onClick={() => setChecking(true)}>{label}</button>
        ) : (
          <>
            {confirmation && (
              <label className="flex w-full items-start gap-2 text-sm">
                <input className="mt-1 accent-brand" name="confirm" type="checkbox" value="yes" required />
                {confirmation}
              </label>
            )}
            <button type="submit" disabled={pending} className={`${authSubmitClass} sm:w-auto`}>
              {pending ? "Saving…" : confirmation ? `Confirm: ${label}` : label}
            </button>
            {confirmation && <button type="button" disabled={pending} className="font-medium text-brand underline"
              onClick={() => setChecking(false)}>Cancel</button>}
          </>
        )}
      </div>
      {state && <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-sm text-brand" : "text-sm text-red-800"}>
        {state.message}
      </p>}
    </form>
  );
}
