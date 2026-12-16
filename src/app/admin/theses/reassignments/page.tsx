import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { ReassignmentList } from "@/components/continuing-theses/ReassignmentCases";
import { PortalLink } from "@/components/research-cells/Details";
import { Card } from "@/components/student/ui";
import { requireRole } from "@/lib/auth/dal";
import { listReassignments } from "@/lib/continuing-theses/intervention-queries";

export const metadata = { title: "Supervisor reassignments" };

async function Content() {
  const user = await requireRole("ADMIN");
  const cases = await listReassignments({ role: "ADMIN", id: user.id });
  return <DashboardShell name={user.name} role={user.role} heading="Supervisor reassignments">
    <div className="mt-6 space-y-5">
      <PortalLink href="/admin/theses">Continuing theses</PortalLink>
      <Card title="Reassignment cases"><ReassignmentList cases={cases} base="/admin/theses/reassignments" /></Card>
    </div>
  </DashboardShell>;
}

export default function Page() {
  return <Suspense fallback={<DashboardLoading />}><Content /></Suspense>;
}
