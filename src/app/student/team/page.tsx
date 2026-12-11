import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { StudentNav } from "@/components/student/StudentNav";
import { TeamActionButton, TeamForms, TeammateSearch } from "@/components/student/TeamForms";
import { Card, StatusBadge } from "@/components/student/ui";
import { formatDhakaDateTime } from "@/lib/academic-periods/schedule";
import { requireRole } from "@/lib/auth/dal";
import { formatAcademicPeriodName } from "@/lib/format";
import { TEAM_MESSAGES } from "@/lib/student-teams/messages";
import { TEAM_CAPACITY, teamOperations } from "@/lib/student-teams/operations";

export const metadata: Metadata = { title: "Your thesis team" };

type TeamPageData = Extract<Awaited<ReturnType<typeof teamOperations.getTeamPage>>, { ok: true }>["value"];
type PeriodLabel = { semester: string; academicYear: number } | null;

function periodName(period: PeriodLabel) {
  return period ? formatAcademicPeriodName(period) : "Legacy group";
}

function displayDate(date: Date | null) {
  return date ? formatDhakaDateTime(date) : "Unscheduled";
}

function Schedule({ data }: { data: TeamPageData }) {
  const { period, formation, reorganizationOpen } = data;
  return (
    <Card title="Team activity">
      {!period ? <p className="text-sm text-muted">No current academic period is published. Team changes are unavailable.</p> : (
        <div className="space-y-3 text-sm">
          <p className="font-medium">{periodName(period)} <span className="font-normal text-muted">(Asia/Dhaka)</span></p>
          <dl className="grid gap-3 sm:grid-cols-2">
            <div>
              <dt className="font-medium">Formation {formation === "NOT_SCHEDULED" ? "unscheduled" : formation?.toLowerCase()}</dt>
              <dd className="text-muted">{displayDate(period.teamFormationOpensAt)} to {displayDate(period.teamFormationClosesAt)}</dd>
            </div>
            <div>
              <dt className="font-medium">Reorganization {reorganizationOpen ? "available" : "unavailable"}</dt>
              <dd className="text-muted">Cutoff {displayDate(period.teamReorganizationDeadlineAt)}</dd>
            </div>
          </dl>
          {formation === "CLOSED" && reorganizationOpen && (
            <p>Only former managed-team members from this period can join an existing team now. New teams and first-time admissions require open formation.</p>
          )}
          {formation === "OPEN" && !reorganizationOpen && (
            <p>Formation is open. Departures, leadership transfers and dissolution are unavailable after the reorganization cutoff.</p>
          )}
        </div>
      )}
    </Card>
  );
}

function Roster({ data }: { data: TeamPageData }) {
  const { membership, period, createBlocked, inviteBlocked, rosterBlocked, eligibility } = data;
  if (!membership) {
    return (
      <Card title="Your team">
        <div className="space-y-3 text-sm">
          <p>You have no active team.</p>
          {eligibility === "incomplete" ? (
            <p>Complete your <Link href="/student/profile" className="font-medium text-brand underline">academic profile</Link> before joining or creating a team.</p>
          ) : eligibility === "unavailable" ? (
            <p>Academic eligibility is temporarily unavailable.</p>
          ) : eligibility === "ineligible" ? (
            <p>You do not currently meet the academic eligibility requirements for joining or creating a team.</p>
          ) : null}
          {!createBlocked && period ? (
            <>
              <p>Start with one member. You can continue individually or invite eligible teammates.</p>
              <TeamActionButton intent="create" label="Create a solo team" targetId={period.id} />
            </>
          ) : <p className="text-muted">Team creation requires an eligible profile and an open formation window.</p>}
        </div>
      </Card>
    );
  }

  const { group, role } = membership;
  const managed = group.academicPeriod !== null;
  const previous = managed && group.academicPeriod?.id !== period?.id;
  const solo = group.members.length === 1;
  const leader = role === "LEADER";
  return (
    <Card title="Your team" badge={<StatusBadge label={managed ? (solo ? "Solo team" : "Managed team") : "Legacy group"} tone="neutral" />}>
      <div className="space-y-4">
        <div>
          <p className="break-words font-semibold">{group.name}</p>
          <p className="text-sm text-muted">{periodName(group.academicPeriod)} · {group.members.length}{managed ? ` of ${TEAM_CAPACITY}` : ""} members</p>
        </div>
        {!managed && <p className="text-sm">This legacy group is read-only here. Its existing supervisor application workflow still applies.</p>}
        {previous && <p className="text-sm">This roster belongs to a previous period. Your active membership still prevents creating or joining another team.</p>}
        {managed && !previous && rosterBlocked && <p className="text-sm text-muted">Roster changes unavailable. {TEAM_MESSAGES[rosterBlocked]}</p>}
        <ul className="divide-y divide-border rounded-md border border-border">
          {group.members.map(member => (
            <li key={member.id} className="space-y-2 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span><strong>{member.student.user.name}</strong> ({member.student.studentCode}){member.id === membership.id ? " · You" : ""}</span>
                <span>{member.role === "LEADER" ? "Leader" : "Member"}</span>
              </div>
              {managed && !previous && !rosterBlocked && leader && member.role === "MEMBER" && (
                <TeamActionButton intent="transfer" label={`Transfer leadership to ${member.student.user.name}`} targetId={member.id} groupId={group.id}
                  confirmation={`${member.student.user.name} will become leader and your outstanding invitations will be cancelled. You will remain a member.`} secondaryButton />
              )}
            </li>
          ))}
        </ul>
        {managed && !previous && !rosterBlocked && (leader ? (
          solo
            ? <TeamActionButton intent="dissolve" label="Dissolve solo team" groupId={group.id}
              confirmation="This ends your membership and cancels outstanding invitations. Your history will be kept." secondaryButton />
            : <p className="text-sm text-muted">Transfer leadership before leaving a team with other members.</p>
        ) : <TeamActionButton intent="leave" label="Leave team" groupId={group.id} targetId={membership.id}
          confirmation="Your membership will end and your history will be kept. Admission to another team is not guaranteed, and reorganization time may be limited." secondaryButton />)}
        {managed && !previous && leader && (inviteBlocked ? (
          <p className="text-sm text-muted">Inviting unavailable. {TEAM_MESSAGES[inviteBlocked]}</p>
        ) : <TeammateSearch groupId={group.id} />)}
        {managed && <p className="text-sm text-muted">Managed teams will submit through the revised thesis proposal workflow.</p>}
      </div>
    </Card>
  );
}

function Invitations({ data }: { data: TeamPageData }) {
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card title="Incoming invitations">
        {!data.incoming.length && <p className="text-sm text-muted">No incoming invitations.</p>}
        <ul className="space-y-3">
          {data.incoming.map(invite => (
            <li key={invite.id} className="space-y-2 rounded-md border border-border p-3 text-sm">
              <p className="font-medium">{invite.group.name} · {invite.status.toLowerCase()}</p>
              <p>{periodName(invite.group.academicPeriod)} · From {invite.inviter.user.name}</p>
              {invite.status === "PENDING" && (
                <>
                  {invite.blocked
                    ? <p className="text-muted">Currently unavailable. {TEAM_MESSAGES[invite.blocked]}</p>
                    : <p>Accepting joins this team and cancels your other pending invitations.</p>}
                  <div className="flex flex-wrap gap-2">
                    {!invite.blocked && <TeamActionButton intent="accept" label="Accept invitation" targetId={invite.id} />}
                    <TeamActionButton intent="decline" label="Decline invitation" targetId={invite.id} secondaryButton />
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Outgoing invitations">
        {!data.outgoing.length && <p className="text-sm text-muted">No outgoing invitations.</p>}
        <ul className="space-y-3">
          {data.outgoing.map(invite => (
            <li key={invite.id} className="space-y-2 rounded-md border border-border p-3 text-sm">
              <p className="font-medium">{invite.group.name} · {invite.status.toLowerCase()}</p>
              <p>{periodName(invite.group.academicPeriod)} · To {invite.recipient.user.name}</p>
              {invite.status === "PENDING" && <p className="text-muted">{invite.available
                ? "Available to accept. This invitation does not reserve a seat."
                : "Currently unavailable to accept. Availability may change."}</p>}
              {invite.canCancel && <TeamActionButton intent="cancel" label="Cancel invitation" targetId={invite.id} secondaryButton />}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

async function TeamPageContent() {
  const user = await requireRole("STUDENT");
  const result = await teamOperations.getTeamPage(user.id);
  return (
    <DashboardShell name={user.name} role={user.role} heading="Your thesis team" nav={<StudentNav current="team" />}>
      <div className="mt-6">
        {result.ok ? (
          <TeamForms>
            <Schedule data={result.value} />
            <Roster data={result.value} />
            <Invitations data={result.value} />
            <Card title="Your membership history">
              {!result.value.history.length && <p className="text-sm text-muted">No membership history yet.</p>}
              <ul className="divide-y divide-border text-sm">
                {result.value.history.map(entry => (
                  <li key={entry.id} className="py-2">
                    <p className="font-medium">{entry.group.name} · {periodName(entry.group.academicPeriod)}</p>
                    <p className="text-muted">{entry.role.toLowerCase()} · Joined {displayDate(entry.joinedAt)}{entry.leftAt ? ` · Left ${displayDate(entry.leftAt)}` : " · Active"}</p>
                  </li>
                ))}
              </ul>
            </Card>
          </TeamForms>
        ) : <p role="alert" className="text-sm text-danger">Team information unavailable. {TEAM_MESSAGES[result.code]}</p>}
      </div>
    </DashboardShell>
  );
}

export default function StudentTeamPage() {
  return <Suspense fallback={<DashboardLoading />}><TeamPageContent /></Suspense>;
}
