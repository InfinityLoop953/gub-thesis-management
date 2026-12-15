import { Suspense } from "react";
import { notFound } from "next/navigation";
import { updateCellAction } from "@/actions/research-cells";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { authInputClass } from "@/components/auth/form-styles";
import { CellFields } from "@/components/research-cells/AdminForms";
import { PortalLink } from "@/components/research-cells/Details";
import { OrganizationForm } from "@/components/research-cells/OrganizationForm";
import { Card, StatusBadge } from "@/components/student/ui";
import { requireRole } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Research cell settings" };

async function Content({ params }: PageProps<"/admin/research-cells/[id]">) {
  const user = await requireRole("ADMIN");
  const { id } = await params;
  const [cell, available] = await Promise.all([
    prisma.researchCell.findUnique({
      where: { id }, include: { faculty: {
        orderBy: { faculty: { user: { name: "asc" } } },
        include: { faculty: { select: { id: true, user: { select: { name: true, isActive: true } } } } },
      } },
    }),
    prisma.faculty.findMany({
      where: { user: { role: "FACULTY" }, researchCells: { none: { researchCellId: id } } },
      orderBy: { user: { name: "asc" } },
      select: { id: true, user: { select: { name: true } }, employeeCode: true },
    }),
  ]);
  if (!cell) notFound();
  const action = updateCellAction.bind(null, { id, revision: cell.updatedAt.toISOString() });
  const head = cell.faculty.find(item => item.isHead);
  return (
    <DashboardShell role="ADMIN" name={user.name} heading={cell.name}>
      <div className="mt-6 space-y-5">
        <PortalLink href="/admin/research-cells">All research cells</PortalLink>
        <Card title="Cell details" badge={<StatusBadge tone={cell.isActive ? "good" : "neutral"}
          label={cell.isActive ? "Active" : "Inactive"} />}>
          <OrganizationForm action={action} intent="edit" label="Save cell details"><CellFields cell={cell} /></OrganizationForm>
          <div className="mt-5 border-t border-border pt-4">
            <OrganizationForm action={action} intent={cell.isActive ? "deactivate" : "activate"}
              label={cell.isActive ? "Deactivate cell" : "Reactivate cell"}
              confirmation={cell.isActive ? "I understand that deactivation clears the Head appointment and preserves affiliations." : undefined} />
          </div>
        </Card>
        <Card title="Faculty affiliations">
          <p className="mb-4 text-sm">{head ? `Head: ${head.faculty.user.name}` : "No Head appointed."}</p>
          {available.length > 0 && <OrganizationForm action={action} intent="add" label="Add affiliation">
            <label className="block space-y-1"><span>Faculty member</span>
              <select className={authInputClass} name="facultyId" required defaultValue="">
                <option value="">Select a faculty member</option>
                {available.map(item => <option key={item.id} value={item.id}>{item.user.name} ({item.employeeCode})</option>)}
              </select>
            </label>
          </OrganizationForm>}
          {!cell.faculty.length && <p className="mt-4 text-sm text-muted">No faculty affiliations.</p>}
          <ul className="mt-4 space-y-3">
            {cell.faculty.map(({ faculty, isHead }) => (
              <li key={faculty.id} className="space-y-3 rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-center gap-2 break-words">
                  <PortalLink href={`/admin/faculty/${faculty.id}`}>{faculty.user.name}</PortalLink>
                  {isHead && <StatusBadge tone="good" label="Head" />}
                  {!faculty.user.isActive && <StatusBadge tone="neutral" label="Inactive account" />}
                </div>
                <div className="flex flex-wrap gap-3">
                  {cell.isActive && faculty.user.isActive && !isHead &&
                    <OrganizationForm action={action} intent="appoint" label={head ? "Replace Head" : "Appoint Head"}
                      confirmation={head ? `I understand that this replaces ${head.faculty.user.name} and revokes their Head authority for this cell.` : undefined}>
                      <input type="hidden" name="facultyId" value={faculty.id} />
                    </OrganizationForm>}
                  <OrganizationForm action={action} intent="remove" label="Remove affiliation"
                    confirmation={isHead ? "I understand that removing this affiliation also removes this person's Head authority." : undefined}>
                    <input type="hidden" name="facultyId" value={faculty.id} />
                  </OrganizationForm>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </DashboardShell>
  );
}

export default function Page(props: PageProps<"/admin/research-cells/[id]">) {
  return <Suspense fallback={<DashboardLoading />}><Content {...props} /></Suspense>;
}
