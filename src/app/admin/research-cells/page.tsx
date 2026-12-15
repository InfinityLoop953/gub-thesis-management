import { Suspense } from "react";
import { createCellAction } from "@/actions/research-cells";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { CellFields } from "@/components/research-cells/AdminForms";
import { PortalLink } from "@/components/research-cells/Details";
import { OrganizationForm } from "@/components/research-cells/OrganizationForm";
import { Card, EmptyState, StatusBadge } from "@/components/student/ui";
import { requireRole } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Manage research cells" };

async function Content() {
  const user = await requireRole("ADMIN");
  const cells = await prisma.researchCell.findMany({
    orderBy: { name: "asc" },
    select: { id: true, code: true, name: true, isActive: true, faculty: {
      where: { isHead: true }, select: { faculty: { select: { user: { select: { name: true } } } } },
    } },
  });
  return (
    <DashboardShell role="ADMIN" name={user.name} heading="Research cells">
      <div className="mt-6 space-y-5">
        <nav className="flex flex-wrap gap-4"><PortalLink href="/admin/dashboard">Administrator dashboard</PortalLink>
          <PortalLink href="/admin/faculty">Manage faculty</PortalLink></nav>
        <Card title="Create research cell">
          <OrganizationForm action={createCellAction} label="Create cell"><CellFields /></OrganizationForm>
        </Card>
        <Card title="All research cells">
          {cells.length ? <ul className="divide-y divide-border">
            {cells.map(cell => <li key={cell.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0 break-words"><PortalLink href={`/admin/research-cells/${cell.id}`}>{cell.name} ({cell.code})</PortalLink>
                <p className="text-sm text-muted">{cell.faculty[0]?.faculty.user.name ?? "No Head appointed"}</p></div>
              <StatusBadge tone={cell.isActive ? "good" : "neutral"} label={cell.isActive ? "Active" : "Inactive"} />
            </li>)}
          </ul> : <EmptyState title="No research cells">Create a cell to manage affiliations and appointments.</EmptyState>}
        </Card>
      </div>
    </DashboardShell>
  );
}

export default function Page() {
  return <Suspense fallback={<DashboardLoading />}><Content /></Suspense>;
}
