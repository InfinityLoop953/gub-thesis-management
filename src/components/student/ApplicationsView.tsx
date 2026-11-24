import Link from "next/link";
import type { SelectionMethod } from "@/generated/prisma/enums";
import type { ApplicationFormData, GroupApplication } from "@/lib/applications/queries";
import { formatDateTime } from "@/lib/format";
import { ApplicationForm } from "./ApplicationForm";
import { APPLICATION_STATUS, Card, EmptyState, linkButtonClass, StatusBadge } from "./ui";

const DIRECTORY = "/student/faculty";

const SELECTION_LABELS: Record<SelectionMethod, string> = {
  MINIMUM_CGPA: "Minimum CGPA",
  INTERVIEW: "Interview",
  PROPOSAL_REVIEW: "Proposal review",
};

function BackToDirectory() {
  return (
    <Link href={DIRECTORY} prefetch={false} className={linkButtonClass}>
      Back to faculty directory
    </Link>
  );
}

function Answer({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line break-words">{value}</dd>
    </div>
  );
}

function ApplicationCard({ application }: { application: GroupApplication }) {
  return (
    <Card
      title={application.facultyName}
      badge={<StatusBadge {...APPLICATION_STATUS[application.status]} />}
    >
      <p className="-mt-3 mb-4 text-sm text-muted">{application.facultyDesignation}</p>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted">Submitted</dt>
          <dd className="mt-0.5 font-medium">
            <time dateTime={application.submittedAt.toISOString()}>
              {formatDateTime(application.submittedAt)}
            </time>
          </dd>
        </div>
        <div>
          <dt className="text-muted">Submitted by</dt>
          <dd className="mt-0.5 font-medium">{application.submittedBy ?? "Not recorded"}</dd>
        </div>
      </dl>
      {application.status === "ACCEPTED" ? (
        <p className="mt-4 rounded-md bg-background px-3 py-2 text-sm">
          The supervisor accepted your group. Final thesis allocation is a separate step.
        </p>
      ) : null}
      <details className="mt-4 border-t border-border pt-3">
        <summary className="cursor-pointer rounded text-sm font-medium text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
          View application details
        </summary>
        <dl className="mt-3 space-y-3">
          <Answer label="Research interests" value={application.researchInterests} />
          <Answer label="Group skills and experience" value={application.groupSkills} />
          <Answer label="Motivation" value={application.motivation} />
          <Answer label="Proposed thesis idea" value={application.proposedTopic ?? "Not provided"} />
        </dl>
      </details>
    </Card>
  );
}

export function ApplicationsView({
  groupName,
  applications,
  submitted,
}: {
  groupName: string | null;
  applications: GroupApplication[];
  submitted: boolean;
}) {
  const showSuccess = submitted && applications[0]?.status === "PENDING";
  return (
    <div className="mt-8 space-y-6">
      {showSuccess ? (
        <p role="status" className="rounded-md border border-brand/25 bg-brand/10 px-4 py-3 text-sm font-medium text-brand">
          Application submitted. Its status is Pending until the supervisor reviews it.
        </p>
      ) : null}
      {!groupName ? (
        <EmptyState title="You are not in a thesis group">
          Applications are submitted by complete thesis groups.
        </EmptyState>
      ) : applications.length === 0 ? (
        <div className="space-y-4">
          <EmptyState title="No applications yet">
            {groupName} has not submitted a supervisor application.
          </EmptyState>
          <BackToDirectory />
        </div>
      ) : (
        <>
          <p className="text-sm text-muted">
            Applications for <span className="font-medium text-foreground">{groupName}</span>,
            newest first.
          </p>
          <div className="space-y-6">
            {applications.map((application) => (
              <ApplicationCard key={application.key} application={application} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function NewApplicationView({ data }: { data: ApplicationFormData }) {
  if (data.state === "NO_PROFILE") {
    return (
      <div className="mt-8">
        <EmptyState title="Academic profile not found">
          Contact the department office to have your student record linked.
        </EmptyState>
      </div>
    );
  }
  if (data.state === "FACULTY_NOT_FOUND") {
    return (
      <div className="mt-8 space-y-4">
        <EmptyState title="Supervisor not found">
          Choose a supervisor from the faculty directory.
        </EmptyState>
        <BackToDirectory />
      </div>
    );
  }

  const { faculty, group } = data;
  return (
    <div className="mt-8 space-y-6">
      <div className="grid items-start gap-6 md:grid-cols-2">
        <Card title="Supervisor">
          <p className="font-semibold">{faculty.name}</p>
          <p className="text-sm text-muted">
            {faculty.designation}, {faculty.department}
          </p>
          <p className="mt-3 text-sm">
            <span className="text-muted">Selection method: </span>
            {SELECTION_LABELS[faculty.selectionMethod]}
          </p>
          {faculty.researchInterests.length ? (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {faculty.researchInterests.map((interest) => (
                <li key={interest} className="rounded-full bg-brand/10 px-2.5 py-1 text-xs font-medium text-brand">
                  {interest}
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
        <Card title="Your group">
          {group ? (
            <>
              <p className="font-semibold">{group.name}</p>
              <ul className="mt-2 divide-y divide-border">
                {group.members.map((member) => (
                  <li key={member.key} className="flex justify-between gap-3 py-2 text-sm">
                    <span className="font-medium">
                      {member.name}
                      {member.isYou ? <span className="font-normal text-muted"> (you)</span> : null}
                    </span>
                    <span className="text-muted">{member.isLeader ? "Leader" : "Member"}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm text-muted">You are not in an active thesis group.</p>
          )}
        </Card>
      </div>

      {data.state === "READY" ? (
        <Card title="Application details">
          <ApplicationForm facultyId={faculty.id} />
        </Card>
      ) : (
        <Card title="You cannot submit this application">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {data.state === "NOT_LEADER" ? (
              <li>Only your group leader can submit supervisor applications.</li>
            ) : (
              data.blockers.map((check) => <li key={check.key}>{check.detail}</li>)
            )}
          </ul>
          <div className="mt-5">
            <BackToDirectory />
          </div>
        </Card>
      )}
    </div>
  );
}
