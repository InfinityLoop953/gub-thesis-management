"use client";

import { createContext, useActionState, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { findTeamCandidate, updateStudentTeam, type TeamActionState, type TeammateState } from "@/actions/student-teams";
import { authInputClass } from "@/components/auth/form-styles";

const button = "rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-strong disabled:opacity-60";
const secondary = "rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-background disabled:opacity-60";
const TeamContext = createContext<{
  action: (form: FormData) => void;
  pending: boolean;
  state: TeamActionState | null;
} | null>(null);

function useTeamAction() {
  const context = useContext(TeamContext);
  if (!context) throw new Error("Team form is outside its action provider.");
  return context;
}

export function TeamForms({ children }: { children: ReactNode }) {
  const [state, action, pending] = useActionState(updateStudentTeam, null);
  return (
    <TeamContext.Provider value={{ state, action, pending }}>
      <div className="space-y-5" aria-busy={pending}>
        {pending && <p role="status" className="text-sm text-muted">Updating team…</p>}
        {state && !pending && (
          <p role={state.ok ? "status" : "alert"} className={state.ok ? "text-sm text-brand" : "text-sm text-danger"}>
            {state.message}
          </p>
        )}
        {children}
      </div>
    </TeamContext.Provider>
  );
}

type ActionFields = {
  intent: "create" | "invite" | "accept" | "decline" | "cancel" | "leave" | "transfer" | "dissolve";
  label: string;
  targetId?: string;
  groupId?: string;
  studentCode?: string;
  secondaryButton?: boolean;
};

export function TeamActionButton({ intent, label, targetId, groupId, studentCode, secondaryButton, confirmation }: ActionFields & {
  confirmation?: string;
}) {
  const { action, pending } = useTeamAction();
  const [reviewing, setReviewing] = useState(false);
  const control = useRef<HTMLButtonElement>(null);
  const focusControl = useRef(false);
  useEffect(() => {
    if (focusControl.current) control.current?.focus();
    focusControl.current = false;
  }, [reviewing]);
  function showConfirmation(show: boolean) {
    focusControl.current = true;
    setReviewing(show);
  }
  const buttonClass = secondaryButton ? secondary : button;
  if (confirmation && !reviewing) {
    return <button ref={control} type="button" className={buttonClass} disabled={pending} onClick={() => showConfirmation(true)}>{label}</button>;
  }
  return (
    <form action={action} onSubmit={() => setReviewing(false)} className={confirmation ? "space-y-3 rounded-md border border-border p-3" : ""}>
      <input type="hidden" name="intent" value={intent} />
      {targetId && <input type="hidden" name="targetId" value={targetId} />}
      {groupId && <input type="hidden" name="groupId" value={groupId} />}
      {studentCode && <input type="hidden" name="studentCode" value={studentCode} />}
      {confirmation && <input type="hidden" name="confirm" value="yes" />}
      {confirmation && <p className="text-sm">{confirmation}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={buttonClass} disabled={pending}>{confirmation ? `Confirm ${label.toLowerCase()}` : label}</button>
        {confirmation && <button ref={control} type="button" className={secondary} onClick={() => showConfirmation(false)}>Cancel confirmation</button>}
      </div>
    </form>
  );
}

export function TeammateSearch({ groupId }: { groupId: string }) {
  const [search, action, pending] = useActionState(findTeamCandidate, {} as TeammateState);
  const { state, pending: isUpdating } = useTeamAction();
  const match = search.match;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">Enter the exact student code. Pending invitations do not reserve a seat.</p>
      <form action={action} aria-busy={pending} className="space-y-2">
        <input type="hidden" name="groupId" value={groupId} />
        <label htmlFor="teammate-code" className="block text-sm font-medium">Student code</label>
        <div className="flex flex-wrap items-center gap-2">
          <input id="teammate-code" name="studentCode" required maxLength={30} autoComplete="off" className={`${authInputClass} sm:max-w-64`} />
          <button className={button} disabled={pending || isUpdating}>{pending ? "Searching…" : "Find teammate"}</button>
        </div>
      </form>
      {search.message && <p role="alert" className="text-sm text-danger">{search.message}</p>}
      {match && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-border p-3">
          <p className="text-sm" role="status">{match.name} <span className="text-muted">({match.code})</span></p>
          {match.canInvite && !(state?.ok && state.sentTo === match.code)
            ? <TeamActionButton intent="invite" label="Send invitation" groupId={groupId} studentCode={match.code} />
            : <p className="text-sm text-muted">An invitation is already pending.</p>}
        </div>
      )}
    </div>
  );
}
