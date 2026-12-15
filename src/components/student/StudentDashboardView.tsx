import Link from "next/link";
import { formatAcademicPeriodName } from "@/lib/format";
import type {
  GroupCompletion,
  StudentDashboardData,
} from "@/lib/students/dashboard";
import { APPLICATION_STATUS, Card, EmptyState, StatusBadge, type Tone } from "./ui";

const COMPLETION: Record<GroupCompletion, { label: string; tone: Tone }> = {
  MANAGED: { label: "Student-managed team", tone: "neutral" },
  COMPLETE: { label: "Complete", tone: "good" },
  NEEDS_MEMBERS: { label: "Incomplete", tone: "warning" },
  NEEDS_REVIEW: { label: "Needs review", tone: "warning" },
};

const ELIGIBILITY_LABELS = {
  eligible: "Eligible for thesis",
  ineligible: "Not yet eligible",
  incomplete: "Incomplete profile",
  unavailable: "Eligibility unavailable",
};

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-background px-4 py-3">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

function AcademicCard({ data }: { data: StudentDashboardData }) {
  const { eligibility } = data;
  const { credits: progress, cgpaMinimum, belowCgpa } = eligibility;
  return (
    <Card
      title="Academic standing"
      badge={
        <StatusBadge
          label={ELIGIBILITY_LABELS[eligibility.status]}
          tone={eligibility.status === "eligible" ? "good" : "warning"}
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
        <Stat label="CGPA" value={data.cgpa?.toFixed(2) ?? "Unavailable"} />
        <Stat label="Completed credits" value={data.completedCredits?.toString() ?? "Unavailable"} />
      </dl>

      {progress ? <div className="mt-6">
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
          {progress.remaining === 0
            ? `You have met the ${progress.required}-credit thesis requirement.`
            : `You need ${progress.remaining} more ${progress.remaining === 1 ? "credit" : "credits"} to meet the credit requirement.`}
        </p>
      </div> : null}
      {typeof cgpaMinimum === "number" && (
        <p className="mt-3 text-sm text-muted">
          {belowCgpa
            ? `Your CGPA is below the general minimum of ${cgpaMinimum.toFixed(2)}.`
            : `You meet the general CGPA requirement of ${cgpaMinimum.toFixed(2)}.`}
        </p>
      )}
      {eligibility.status === "unavailable" && (
        <p className="mt-6 text-sm text-muted">The thesis eligibility policy is unavailable.</p>
      )}
      {eligibility.status === "incomplete" && (
        <div className="mt-6 space-y-2 text-sm">
          <p className="text-muted">A complete academic profile is required for thesis eligibility.</p>
          <Link href="/student/profile" prefetch={false} className="font-medium text-brand underline underline-offset-4">
            Complete your academic profile
          </Link>
        </div>
      )}
    </Card>
  );
}

function GroupCard({ data }: { data: StudentDashboardData }) {
  const { group } = data;
  if (!group) {
    return (
      <Card title="Thesis group">
        <EmptyState title="You are not in a thesis group">
          {data.eligibility.status === "eligible"
            ? "You meet the general academic requirements."
            : "Check your academic standing for the current requirements."}
        </EmptyState>
        <Link href="/student/team" prefetch={false} className="mt-3 inline-block text-sm font-medium text-brand underline">Open Team page</Link>
      </Card>
    );
  }

  return (
    <Card title="Thesis group" badge={<StatusBadge {...COMPLETION[group.completion]} />}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="font-semibold">{group.name}</p>
        <p className="shrink-0 text-sm text-muted tabular-nums">
          {group.completion === "MANAGED"
            ? (group.memberCount === 1 ? "Solo team" : `${group.memberCount} members`)
            : `${group.memberCount} of ${group.requiredSize} members`}
        </p>
      </div>
      {group.period && <p className="mt-1 text-sm text-muted">{formatAcademicPeriodName(group.period)}</p>}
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
      <Link href="/student/team" prefetch={false} className="mt-3 inline-block text-sm font-medium text-brand underline">Open Team page</Link>
    </Card>
  );
}

function ApplicationCard({ data }: { data: StudentDashboardData }) {
  const { application, group } = data;
  if (!application) {
    return (
      <Card title="Supervisor application">
        <EmptyState title="No application yet">
          {group?.completion === "MANAGED"
            ? "Student-managed teams will submit through the revised proposal workflow."
            : group
            ? "Your group has not submitted a supervisor application."
            : "Applications are submitted by complete thesis groups."}
        </EmptyState>
      </Card>
    );
  }

  return (
    <Card title="Supervisor application" badge={<StatusBadge {...APPLICATION_STATUS[application.status]} />}>
      <dl className="space-y-4">
        <div>
          <dt className="text-sm text-muted">Supervisor</dt>
          <dd className="mt-0.5 font-medium">{application.facultyName}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted">Proposed topic</dt>
          <dd className="mt-0.5 font-medium break-words">
            {application.proposedTopic ?? "Not provided"}
          </dd>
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
      <Link
        href="/student/applications"
        prefetch={false}
        className="mt-5 inline-block text-sm font-medium text-brand underline underline-offset-2"
      >
        View my applications
      </Link>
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
