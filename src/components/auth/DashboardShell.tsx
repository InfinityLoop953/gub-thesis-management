import type { ReactNode } from "react";
import type { PortalRole } from "@/config/auth";
import { LogoutButton } from "./LogoutButton";

const ROLE_LABELS: Record<PortalRole, string> = {
  STUDENT: "Student",
  FACULTY: "Faculty",
  ADMIN: "Administrator",
};

function Header({ action, nav }: { action?: ReactNode; nav?: ReactNode }) {
  return (
    <header className="bg-brand text-white">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <p className="font-semibold">GUB Thesis Management</p>
        {action}
      </div>
      {nav ? (
        <div className="border-t border-white/15">
          <div className="mx-auto w-full max-w-5xl px-1 sm:px-3">{nav}</div>
        </div>
      ) : null}
    </header>
  );
}

export function DashboardShell({
  name,
  role,
  children,
  heading,
  nav,
}: {
  name: string;
  role: PortalRole;
  children?: ReactNode;
  heading?: string;
  nav?: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-1 flex-col">
      <Header action={<LogoutButton />} nav={nav} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 sm:py-12">
        <p className="text-sm font-medium text-brand">{ROLE_LABELS[role]} portal</p>
        <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">{heading ?? `Welcome, ${name}`}</h1>
        {children ?? (
          <section className="mt-8 rounded-lg border border-border bg-white p-6">
            <dl className="grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-muted">Signed in as</dt>
                <dd className="mt-1 font-medium">{name}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted">Role</dt>
                <dd className="mt-1 font-medium">{ROLE_LABELS[role]}</dd>
              </div>
            </dl>
            <p className="mt-6 border-t border-border pt-4 text-sm text-muted">
              Your dashboard tools will appear here in a later milestone.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}

export function DashboardLoading() {
  return (
    <div className="flex min-h-screen flex-1 flex-col">
      <Header />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-12 text-muted sm:px-6">
        <p role="status">Verifying your session…</p>
      </main>
    </div>
  );
}
