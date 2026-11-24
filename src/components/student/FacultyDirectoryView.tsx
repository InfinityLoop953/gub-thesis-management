import Form from "next/form";
import Link from "next/link";
import type { SelectionMethod } from "@/generated/prisma/enums";
import type {
  FacultyDirectoryData,
  FacultyDirectoryEntry,
} from "@/lib/students/faculty-directory";
import type {
  Availability,
  CheckOutcome,
  RequirementCheck,
} from "@/lib/supervisors/requirements";
import { Card, EmptyState, linkButtonClass, StatusBadge, type Tone } from "./ui";

const DIRECTORY_PATH = "/student/faculty";

const SELECTION_LABELS: Record<SelectionMethod, string> = {
  MINIMUM_CGPA: "Minimum CGPA",
  INTERVIEW: "Interview",
  PROPOSAL_REVIEW: "Proposal review",
};

const AVAILABILITY: Record<Availability, { label: string; tone: Tone }> = {
  AVAILABLE: { label: "Available", tone: "good" },
  FULL: { label: "Full", tone: "warning" },
  UNAVAILABLE: { label: "Unavailable", tone: "neutral" },
};

const OUTCOME: Record<CheckOutcome, { label: string; symbol: string; className: string }> = {
  met: { label: "Met", symbol: "✓", className: "bg-brand/10 text-brand" },
  not_met: { label: "Not met", symbol: "!", className: "bg-amber-50 text-amber-900" },
  not_applicable: { label: "Not applicable", symbol: "–", className: "bg-background text-muted" },
};

function CheckList({ checks }: { checks: RequirementCheck[] }) {
  return (
    <ul className="divide-y divide-border">
      {checks.map((check) => {
        const outcome = OUTCOME[check.outcome];
        return (
          <li key={check.key} className="flex items-start gap-3 py-2.5">
            <span
              aria-hidden="true"
              className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-xs font-bold ${outcome.className}`}
            >
              {outcome.symbol}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {check.label}
                <span className="sr-only">: {outcome.label}</span>
              </p>
              <p className="text-sm text-muted">{check.detail}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function ReadinessCard({ data }: { data: FacultyDirectoryData }) {
  const { readiness, groupName } = data;
  return (
    <Card
      title="Your application readiness"
      badge={
        <StatusBadge
          label={readiness.meetsRequirements ? "Group requirements met" : "Cannot apply currently"}
          tone={readiness.meetsRequirements ? "good" : "warning"}
        />
      }
    >
      {groupName ? (
        <p className="mb-2 text-sm text-muted">
          Evaluating <span className="font-medium text-foreground">{groupName}</span>
        </p>
      ) : null}
      <CheckList checks={readiness.checks} />
      {data.permissionNote ? (
        <p className="mt-3 rounded-md bg-background px-3 py-2 text-sm">{data.permissionNote}</p>
      ) : null}
      <p className="mt-3 border-t border-border pt-3 text-sm text-muted">
        Meeting measurable requirements does not mean a supervisor has selected your
        group. Each supervisor makes the final decision.
      </p>
    </Card>
  );
}

function SearchBar({ query, resultCount, total }: { query: string; resultCount: number; total: number }) {
  return (
    <div>
      <Form key={query} action={DIRECTORY_PATH} prefetch={false} role="search" className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="faculty-search" className="sr-only">
          Search by faculty name or research interest
        </label>
        <input
          id="faculty-search"
          name="q"
          type="search"
          maxLength={80}
          defaultValue={query}
          placeholder="Search by name or research interest"
          className="min-w-0 flex-1 rounded-md border border-border bg-white px-3 py-2.5 text-base outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20"
        />
        <button
          type="submit"
          className="rounded-md bg-brand px-5 py-2.5 font-medium text-white transition hover:bg-brand-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          Search
        </button>
      </Form>
      <p role="status" className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-muted">
        <span>
          Showing {resultCount} of {total} faculty
        </span>
        {query ? (
          <Link href={DIRECTORY_PATH} prefetch={false} className="font-medium text-brand underline underline-offset-2">
            Clear search
          </Link>
        ) : null}
      </p>
    </div>
  );
}

function ProfileFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-background px-3 py-2.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm font-semibold">{value}</dd>
    </div>
  );
}

function FacultyCard({ faculty }: { faculty: FacultyDirectoryEntry }) {
  return (
    <Card title={faculty.name} badge={<StatusBadge {...AVAILABILITY[faculty.availability]} />}>
      <p className="-mt-3 mb-4 text-sm text-muted">{faculty.designation}</p>

      <h3 className="sr-only">Research interests</h3>
      {faculty.researchInterests.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {faculty.researchInterests.map((interest) => (
            <li key={interest} className="rounded-full bg-brand/10 px-2.5 py-1 text-xs font-medium text-brand">
              {interest}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">Research interests not listed.</p>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-2">
        <ProfileFact label="Selection method" value={SELECTION_LABELS[faculty.selectionMethod]} />
        <ProfileFact
          label="Minimum CGPA"
          value={faculty.minCgpa === null ? "Not applicable" : faculty.minCgpa.toFixed(2)}
        />
        <ProfileFact label="Supervision capacity" value={`${faculty.capacity} groups`} />
        <ProfileFact label="Places remaining" value={String(faculty.remainingCapacity)} />
      </dl>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <StatusBadge
          label={faculty.meetsRequirements ? "Meets measurable requirements" : "Cannot apply currently"}
          tone={faculty.meetsRequirements ? "good" : "warning"}
        />
        {faculty.canApply ? (
          <Link
            href={`/student/applications/new?faculty=${faculty.id}`}
            prefetch={false}
            className={linkButtonClass}
          >
            Apply to {faculty.name}
          </Link>
        ) : null}
      </div>

      <details className="group mt-4 border-t border-border pt-3">
        <summary className="cursor-pointer rounded text-sm font-medium text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
          View profile and requirements
        </summary>
        <div className="mt-3">
          <p className="text-sm">
            <span className="text-muted">Department: </span>
            <span className="font-medium">{faculty.department}</span>
          </p>
          <div className="mt-2">
            <CheckList checks={faculty.checks} />
          </div>
          <p className="mt-2 text-xs text-muted">
            {faculty.meetsRequirements
              ? "Your group meets the measurable requirements. Selection remains the supervisor's decision."
              : "Your group cannot currently apply to this supervisor for the reasons above."}
          </p>
        </div>
      </details>
    </Card>
  );
}

export function FacultyDirectoryView({ data }: { data: FacultyDirectoryData }) {
  return (
    <div className="mt-8 space-y-6">
      <ReadinessCard data={data} />
      <SearchBar query={data.query} resultCount={data.faculty.length} total={data.totalFaculty} />
      {data.totalFaculty === 0 ? (
        <EmptyState title="No faculty records">Faculty profiles have not been added yet.</EmptyState>
      ) : data.faculty.length === 0 ? (
        <EmptyState title="No faculty found">
          No faculty match your search. Try a different name or research interest.
        </EmptyState>
      ) : (
        <div className="grid items-start gap-6 md:grid-cols-2">
          {data.faculty.map((faculty) => (
            <FacultyCard key={faculty.id} faculty={faculty} />
          ))}
        </div>
      )}
    </div>
  );
}
