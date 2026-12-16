import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { PortalLink } from "@/components/research-cells/Details";
import { Card, EmptyState } from "@/components/student/ui";
import { requireRole } from "@/lib/auth/dal";
import { listReviewCells } from "@/lib/review/queries";

export const metadata = { title: "Research Cell review" };

async function Content() {
  const user = await requireRole("FACULTY");
  const cells = await listReviewCells(user.id);
  return <DashboardShell name={user.name} role="FACULTY" heading="Research Cell review">
    <div className="mt-6 space-y-5">
      <PortalLink href="/faculty/dashboard">Faculty dashboard</PortalLink>
      {cells.length > 0 && <div><PortalLink href="/faculty/review/reassignments">Supervisor reassignments</PortalLink></div>}
      {cells.length ? <Card title="Your review queues">
        <ul className="space-y-3">{cells.map(cell => <li key={cell.id}>
          <PortalLink href={`/faculty/review/${cell.id}`}>{cell.name} · {cell.code}</PortalLink>
        </li>)}</ul>
      </Card> : <EmptyState title="No authorized review queues">A current Head appointment in an active research cell is required.</EmptyState>}
    </div>
  </DashboardShell>;
}

export default function Page() {
  return <Suspense fallback={<DashboardLoading />}><Content /></Suspense>;
}
