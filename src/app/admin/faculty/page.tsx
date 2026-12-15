import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { PortalLink } from "@/components/research-cells/Details";
import { Card, EmptyState, StatusBadge } from "@/components/student/ui";
import { requireRole } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Manage faculty" };

async function Content() {
  const user = await requireRole("ADMIN");
  const faculty = await prisma.faculty.findMany({
    where: { user: { role: "FACULTY" } }, orderBy: { user: { name: "asc" } },
    select: { id: true, designation: true, department: true, user: { select: { name: true, isActive: true } } },
  });
  return (
    <DashboardShell role="ADMIN" name={user.name} heading="Faculty management">
      <div className="mt-6 space-y-5">
        <nav className="flex flex-wrap gap-4"><PortalLink href="/admin/dashboard">Administrator dashboard</PortalLink>
          <PortalLink href="/admin/research-cells">Manage research cells</PortalLink></nav>
        <Card title="Faculty accounts">
          {faculty.length ? <ul className="divide-y divide-border">
            {faculty.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0 break-words">
                <PortalLink href={`/admin/faculty/${item.id}`}>{item.user.name}</PortalLink>
                <p className="text-sm text-muted">{item.designation} · {item.department}</p>
              </div>
              <StatusBadge tone={item.user.isActive ? "good" : "neutral"} label={item.user.isActive ? "Active" : "Inactive"} />
            </li>)}
          </ul> : <EmptyState title="No faculty profiles">Use the authorized local faculty provisioning command to add a profile.</EmptyState>}
        </Card>
      </div>
    </DashboardShell>
  );
}

export default function Page() {
  return <Suspense fallback={<DashboardLoading />}><Content /></Suspense>;
}
