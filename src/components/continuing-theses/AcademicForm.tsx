"use client";

import { useActionState, type ReactNode } from "react";
import type { AcademicActionState } from "@/actions/continuing-theses";
import { authSubmitClass } from "@/components/auth/form-styles";

export function AcademicForm({ action, submit, children }: {
  action: (state: AcademicActionState, form: FormData) => Promise<AcademicActionState>;
  submit: string;
  children: ReactNode;
}) {
  const [state, dispatch, pending] = useActionState(action, null);
  return <form action={dispatch}>
    <fieldset className="space-y-3" disabled={pending}>
      {children}
      <button type="submit" className={`${authSubmitClass} sm:w-auto`}>{pending ? "Saving…" : submit}</button>
    </fieldset>
    {state && <p className="mt-2 text-sm" role={state.ok ? "status" : "alert"}>{state.message}</p>}
  </form>;
}
