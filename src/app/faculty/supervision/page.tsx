import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { PortalLink } from "@/components/research-cells/Details";
import { Card, EmptyState } from "@/components/student/ui";
import { formatDhakaDateTime, SEMESTER_LABELS } from "@/lib/academic-periods/schedule";
import { requireRole } from "@/lib/auth/dal";
import { listSupervision } from "@/lib/review/queries";
import { listSupervisorTransfers } from "@/lib/continuing-theses/transfer-queries";
import { TransferList } from "@/components/continuing-theses/TransferCases";

export const metadata = { title: "Confirmed supervision" };

async function Content() {
  const user = await requireRole("FACULTY");
  const [assignments, transfers] = await Promise.all([listSupervision(user.id), listSupervisorTransfers(user.id)]);
  return <DashboardShell name={user.name} role="FACULTY" heading="Confirmed supervision">
    <div className="mt-6 space-y-5">
      <PortalLink href="/faculty/dashboard">Faculty dashboard</PortalLink>
      <Card title="Your supervised teams">
        {assignments.length ? <ul className="divide-y divide-border">{assignments.map(item => <li key={item.id} className="break-words py-3">
          <PortalLink href={`/faculty/supervision/${item.id}`}>{item.topicRevisions[0]?.title ?? item.title}</PortalLink>
          <p className="text-sm text-muted">{item.team.name} · {SEMESTER_LABELS[item.proposal.semester]} {item.proposal.academicYear}</p>
          <p className="text-sm text-muted">Allocated {formatDhakaDateTime(item.allocatedAt)}</p>
        </li>)}</ul> : <EmptyState title="No confirmed supervision">Allocated teams will appear here.</EmptyState>}
      </Card>
      <Card title="Membership transfer cases">
        <TransferList cases={transfers} base="/faculty/supervision/transfers" />
      </Card>
    </div>
  </DashboardShell>;
}

export default function Page() {
  return <Suspense fallback={<DashboardLoading />}><Content /></Suspense>;
}
