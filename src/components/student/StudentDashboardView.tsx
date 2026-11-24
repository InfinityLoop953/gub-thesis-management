import type { ReactNode } from "react";
import type { ApplicationStatus } from "@/generated/prisma/enums";
import type {
  GroupCompletion,
  StudentDashboardData,
} from "@/lib/students/dashboard";

type Tone = "good" | "warning" | "neutral";

const TONE_CLASSES: Record<Tone, string> = {
  good: "border-brand/25 bg-brand/10 text-brand",
  warning: "border-amber-700/30 bg-amber-50 text-amber-900",
  neutral: "border-border bg-background text-foreground",
};

const COMPLETION: Record<GroupCompletion, { label: string; tone: Tone }> = {
  COMPLETE: { label: "Complete", tone: "good" },
  NEEDS_MEMBERS: { label: "Incomplete", tone: "warning" },
  NEEDS_REVIEW: { label: "Needs review", tone: "warning" },
};

const APPLICATION: Record<ApplicationStatus, { label: string; tone: Tone }> = {
  SUBMITTED: { label: "Submitted", tone: "neutral" },
  UNDER_REVIEW: { label: "Under review", tone: "neutral" },
  ACCEPTED: { label: "Accepted by supervisor", tone: "good" },
  REJECTED: { label: "Not accepted", tone: "warning" },
  WITHDRAWN: { label: "Withdrawn", tone: "neutral" },
};

function StatusBadge({ label, tone }: { label: string; tone: Tone }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${TONE_CLASSES[tone]}`}
    >
      <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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

function Card({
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

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-background px-4 py-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-background px-4 py-6 text-center">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted">{children}</p>
    </div>
  );
}

function AcademicCard({ data }: { data: StudentDashboardData }) {
  const { progress } = data;
  return (
    <Card
      title="Academic standing"
      badge={
        <StatusBadge
          label={progress.isEligible ? "Eligible for thesis" : "Not yet eligible"}
          tone={progress.isEligible ? "good" : "warning"}
        />
      }
    >
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg bg-background px-4 py-3">
          <dt className="text-sm text-muted">Student</dt>
          <dd className="mt-1 font-semibold">{data.name}</dd>
          <dd className="text-sm text-muted">{data.department}</dd>
        </div>
        <Stat label="Student ID" value={data.studentCode} />
        <Stat label="CGPA" value={data.cgpa.toFixed(2)} />
        <Stat label="Completed credits" value={String(data.completedCredits)} />
      </dl>

      <div className="mt-6">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span id="credit-progress-label" className="font-medium">
            Progress to {progress.required} credits
          </span>
          <span className="font-semibold tabular-nums">{progress.percent}%</span>
        </div>
        <div
          role="progressbar"
          aria-labelledby="credit-progress-label"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress.percent}
          aria-valuetext={`${data.completedCredits} of ${progress.required} required credits`}
          className="h-2.5 overflow-hidden rounded-full bg-border/70"
        >
          <div
            className="h-full rounded-full bg-brand"
            style={{ width: `${progress.percent}%` }}
          />
        </div>
        <p className="mt-3 text-sm text-muted">
          {progress.isEligible
            ? `You have met the ${progress.required}-credit thesis requirement.`
            : `You need ${progress.remaining} more ${progress.remaining === 1 ? "credit" : "credits"} to become eligible.`}
        </p>
      </div>
    </Card>
  );
}

function GroupCard({ data }: { data: StudentDashboardData }) {
  const { group } = data;
  if (!group) {
    return (
      <Card title="Thesis group">
        <EmptyState title="You are not in a thesis group">
          {data.progress.isEligible
            ? "You meet the credit requirement to be part of a thesis group."
            : `You can join a thesis group after completing ${data.progress.required} credits.`}
        </EmptyState>
      </Card>
    );
  }

  return (
    <Card title="Thesis group" badge={<StatusBadge {...COMPLETION[group.completion]} />}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-semibold">{group.name}</p>
        <p className="shrink-0 text-sm text-muted tabular-nums">
          {group.memberCount} of {group.requiredSize} members
        </p>
      </div>
      <ul className="mt-4 divide-y divide-border">
        {group.members.map((member) => (
          <li key={member.key} className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0 break-words font-medium">
              {member.name}
              {member.isYou ? <span className="font-normal text-muted"> (you)</span> : null}
            </span>
            <span className="shrink-0 text-sm text-muted">
              {member.isLeader ? "Leader" : "Member"}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ApplicationCard({ data }: { data: StudentDashboardData }) {
  const { application, group } = data;
  if (!application) {
    return (
      <Card title="Supervisor application">
        <EmptyState title="No application yet">
          {group
            ? "Your group has not submitted a supervisor application."
            : "Applications are submitted by complete thesis groups."}
        </EmptyState>
      </Card>
    );
  }

  return (
    <Card title="Supervisor application" badge={<StatusBadge {...APPLICATION[application.status]} />}>
      <dl className="space-y-4">
        <div>
          <dt className="text-sm text-muted">Supervisor</dt>
          <dd className="mt-0.5 font-medium">{application.facultyName}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Proposed topic</dt>
          <dd className="mt-0.5 font-medium break-words">{application.proposedTopic}</dd>
        </div>
        {application.status === "ACCEPTED" ? (
          <div>
            <dt className="text-sm text-muted">Final thesis allocation</dt>
            <dd className="mt-0.5 font-medium">
              {group?.allocationStatus === "ALLOCATED" ? "Allocated" : "Not allocated yet"}
            </dd>
          </div>
        ) : null}
      </dl>
    </Card>
  );
}

export function StudentDashboardView({ data }: { data: StudentDashboardData }) {
  return (
    <div className="mt-8 space-y-6">
      <AcademicCard data={data} />
      <div className="grid items-start gap-6 md:grid-cols-2">
        <GroupCard data={data} />
        <ApplicationCard data={data} />
      </div>
    </div>
  );
}

export function StudentProfileMissing() {
  return (
    <div className="mt-8">
      <EmptyState title="Academic profile not found">
        Contact the department office to have your student record linked.
      </EmptyState>
    </div>
  );
}
