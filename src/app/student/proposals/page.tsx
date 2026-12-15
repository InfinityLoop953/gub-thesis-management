import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { PortalLink } from "@/components/research-cells/Details";
import { StudentNav } from "@/components/student/StudentNav";
import { ProposalStatus } from "@/components/student/ProposalSummary";
import { Card, EmptyState } from "@/components/student/ui";
import { formatDhakaDateTime } from "@/lib/academic-periods/schedule";
import { requireRole } from "@/lib/auth/dal";
import { proposalMessages, proposalOperations, ProposalError } from "@/lib/proposals/operations";
import { ACTIVE_PROPOSAL_STATUSES } from "@/lib/proposals/participation";
import { listProposals } from "@/lib/proposals/queries";

export const metadata = { title: "Thesis proposals" };

async function Content() {
  const user = await requireRole("STUDENT");
  const [preview, attempts] = await Promise.all([
    proposalOperations.preview(user.id).catch(error => { if (error instanceof ProposalError) return null; throw error; }),
    listProposals(user.id),
  ]);
  const active = attempts.find(attempt => ACTIVE_PROPOSAL_STATUSES.some(status => status === attempt.status));
  return (
    <DashboardShell name={user.name} role="STUDENT" heading="Thesis proposals" nav={<StudentNav current="proposals" />}>
      <div className="mt-6 space-y-5">
        <Card title="Submission readiness">
          <p className="text-sm">{preview ? preview.code ? proposalMessages[preview.code] : "Your team can prepare a proposal." : proposalMessages.ACCOUNT}</p>
          {preview?.team && <p className="mt-2 break-words text-sm text-muted">{preview.team.name} · {preview.team.members.length} participants</p>}
          {preview && !preview.code && <div className="mt-3"><PortalLink href="/student/proposals/new">Prepare proposal</PortalLink></div>}
        </Card>
        {active && <Card title="Active proposal" badge={<ProposalStatus status={active.status} />}>
          <PortalLink href={`/student/proposals/${active.id}`}>{active.title}</PortalLink>
          {active.continuingThesis && <p className="mt-2 text-sm text-muted">Confirmed supervisor: {active.continuingThesis.supervisorName}</p>}
        </Card>}
        <Card title="Proposal history">
          {attempts.length ? <ul className="divide-y divide-border">
            {attempts.map(attempt => <li key={attempt.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0 break-words">
                <PortalLink href={`/student/proposals/${attempt.id}`}>{attempt.title}</PortalLink>
                <p className="text-sm text-muted">{formatDhakaDateTime(attempt.submittedAt)} · {attempt.researchCellName}</p>
              </div>
              <ProposalStatus status={attempt.status} />
            </li>)}
          </ul> : <EmptyState title="No proposal attempts">Proposals you participate in will appear here.</EmptyState>}
        </Card>
      </div>
    </DashboardShell>
  );
}

export default function Page() {
  return <Suspense fallback={<DashboardLoading />}><Content /></Suspense>;
}
