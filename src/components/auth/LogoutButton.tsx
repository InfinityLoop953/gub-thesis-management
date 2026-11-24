"use client";

import { useActionState } from "react";
import { logout } from "@/actions/auth";
import { LOGIN_PATH } from "@/config/auth";

async function logoutAndClearPage() {
  await logout();
  // A full reload clears private data kept in hidden client-side routes.
  window.location.replace(LOGIN_PATH);
}

export function LogoutButton() {
  const [, formAction, pending] = useActionState(logoutAndClearPage, undefined);

  return (
    <form action={formAction}>
      <button
        type="submit"
        disabled={pending}
        className="rounded-md border border-white/40 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-not-allowed disabled:opacity-70"
      >
        {pending ? "Signing out…" : "Sign out"}
      </button>
    </form>
  );
}
