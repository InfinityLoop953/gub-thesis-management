import { Suspense } from "react";
import { notFound } from "next/navigation";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { authInputClass, authSubmitClass } from "@/components/auth/form-styles";
import { PortalLink } from "@/components/research-cells/Details";
import { ProposalStatus } from "@/components/student/ProposalSummary";
import { Card, EmptyState } from "@/components/student/ui";
import { formatDhakaDateTime, SEMESTER_LABELS } from "@/lib/academic-periods/schedule";
import { requireRole } from "@/lib/auth/dal";
import { getReviewQueue, listReviewPeriods, reviewStatuses } from "@/lib/review/queries";

export const metadata = { title: "Cell proposal queue" };

async function Content({ params, searchParams }: PageProps<"/faculty/review/[cellId]">) {
  const user = await requireRole("FACULTY");
  const { cellId } = await params;
  const { period, status } = await searchParams;
  const selectedPeriod = typeof period === "string" ? period : undefined;
  const selectedStatus = typeof status === "string" ? status : undefined;
  const [cell, periods] = await Promise.all([
    getReviewQueue(user.id, cellId, selectedPeriod, selectedStatus), listReviewPeriods(user.id, cellId),
  ]);
  if (!cell) notFound();
  return <DashboardShell name={user.name} role="FACULTY" heading={cell.name}>
    <div className="mt-6 space-y-5">
      <PortalLink href="/faculty/review">Review queues</PortalLink>
      <Card title="Proposal queue">
        <form className="mb-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <label>Academic period<select className={authInputClass} name="period" defaultValue={selectedPeriod ?? ""}>
            <option value="">All periods</option>
            {periods.map(item => <option key={item.id} value={item.id}>{SEMESTER_LABELS[item.semester]} {item.academicYear}
              {item.status === "ARCHIVED" ? " (archived)" : ""}</option>)}
          </select></label>
          <label>Status<select className={authInputClass} name="status" defaultValue={selectedStatus ?? ""}>
            <option value="">Awaiting decision</option><option value="ALL">All statuses</option>
            {reviewStatuses.map(value => <option key={value} value={value}>{value.toLowerCase().replaceAll("_", " ")}</option>)}
          </select></label>
          <button className={authSubmitClass}>Filter</button>
        </form>
        {cell.proposals.length ? <ul className="divide-y divide-border">{cell.proposals.map(proposal => <li key={proposal.id}
          className="flex flex-wrap items-start justify-between gap-3 py-3">
          <div className="min-w-0 break-words">
            <PortalLink href={`/faculty/review/${cell.id}/${proposal.id}`}>{proposal.title}</PortalLink>
            <p className="mt-1 text-sm text-muted">{proposal.teamName} · {SEMESTER_LABELS[proposal.semester]} {proposal.academicYear}</p>
            <p className="text-sm text-muted">{formatDhakaDateTime(proposal.submittedAt)}</p>
          </div><ProposalStatus status={proposal.status} />
        </li>)}</ul> : <EmptyState title="No matching proposals">Change the filters to view other submissions or past decisions.</EmptyState>}
      </Card>
    </div>
  </DashboardShell>;
}

export default function Page(props: PageProps<"/faculty/review/[cellId]">) {
  return <Suspense fallback={<DashboardLoading />}><Content {...props} /></Suspense>;
}
