import type { ReactNode } from "react";
import type { ApplicationStatus } from "@/generated/prisma/enums";

export type Tone = "good" | "warning" | "neutral";

export const APPLICATION_STATUS: Record<ApplicationStatus, { label: string; tone: Tone }> = {
  PENDING: { label: "Pending", tone: "neutral" },
  UNDER_REVIEW: { label: "Under review", tone: "neutral" },
  ACCEPTED: { label: "Accepted by supervisor", tone: "good" },
  REJECTED: { label: "Not accepted", tone: "warning" },
  WITHDRAWN: { label: "Withdrawn", tone: "neutral" },
};

export const linkButtonClass =
  "inline-flex items-center justify-center rounded-md bg-brand px-4 py-2 text-sm font-medium text-white transition hover:bg-brand-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

const TONE_CLASSES: Record<Tone, string> = {
  good: "border-brand/25 bg-brand/10 text-brand",
  warning: "border-amber-700/30 bg-amber-50 text-amber-900",
  neutral: "border-border bg-background text-foreground",
};

export function StatusBadge({ label, tone }: { label: string; tone: Tone }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${TONE_CLASSES[tone]}`}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {tone === "good" ? (
          <path d="m3 8.5 3.2 3.2L13 5" />
        ) : tone === "warning" ? (
          <path d="M8 3v6M8 12.5v.5" />
        ) : (
          <circle cx="8" cy="8" r="4.5" />
        )}
      </svg>
      {label}
    </span>
  );
}

export function Card({
  title,
  badge,
  children,
}: {
  title: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {badge}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-background px-4 py-6 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted">{children}</p>
    </div>
  );
}
