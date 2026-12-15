import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { PortalLink } from "@/components/research-cells/Details";
import { StudentNav } from "@/components/student/StudentNav";
import { Card, EmptyState } from "@/components/student/ui";
import { requireRole } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Research cells" };

async function Content() {
  const user = await requireRole("STUDENT");
  const cells = await prisma.researchCell.findMany({
    where: { isActive: true }, orderBy: { name: "asc" },
    select: { id: true, name: true, code: true, description: true },
  });
  return (
    <DashboardShell role="STUDENT" name={user.name} heading="Research cells" nav={<StudentNav current="research-cells" />}>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {cells.length ? cells.map(cell => <Card key={cell.id} title={cell.name}>
          <p className="mb-3 break-words text-sm text-muted">{cell.description || cell.code}</p>
          <PortalLink href={`/student/research-cells/${cell.id}`}>View {cell.name}</PortalLink>
        </Card>) : <EmptyState title="No active research cells">Research cells will appear here when available.</EmptyState>}
      </div>
    </DashboardShell>
  );
}

export default function Page() {
  return <Suspense fallback={<DashboardLoading />}><Content /></Suspense>;
}
