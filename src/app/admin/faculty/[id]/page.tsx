import { Suspense } from "react";
import { notFound } from "next/navigation";
import { updateFacultyAction } from "@/actions/research-cells";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { FacultyFields } from "@/components/research-cells/AdminForms";
import { PortalLink } from "@/components/research-cells/Details";
import { OrganizationForm } from "@/components/research-cells/OrganizationForm";
import { Card, StatusBadge } from "@/components/student/ui";
import { toInterests } from "@/lib/applications/applicant";
import { requireRole } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Faculty settings" };

async function Content({ params }: PageProps<"/admin/faculty/[id]">) {
  const user = await requireRole("ADMIN");
  const { id } = await params;
  const faculty = await prisma.faculty.findUnique({
    where: { id, user: { role: "FACULTY" } },
    include: {
      user: { select: { name: true, isActive: true } },
      researchCells: { orderBy: { researchCell: { name: "asc" } }, include: { researchCell: true } },
    },
  });
  if (!faculty) notFound();
  const action = updateFacultyAction.bind(null, { id, revision: faculty.updatedAt.toISOString() });
  const active = faculty.user.isActive;
  return (
    <DashboardShell role="ADMIN" name={user.name} heading={faculty.user.name}>
      <div className="mt-6 space-y-5">
        <PortalLink href="/admin/faculty">All faculty</PortalLink>
        <Card title="Institutional profile and supervision settings">
          <OrganizationForm action={action} intent="edit" label="Save faculty settings">
            <FacultyFields faculty={faculty} name={faculty.user.name} />
          </OrganizationForm>
        </Card>
        <Card title="Account activation" badge={<StatusBadge tone={active ? "good" : "neutral"} label={active ? "Active" : "Inactive"} />}>
          <OrganizationForm action={action} intent={active ? "deactivate" : "activate"}
            label={active ? "Deactivate faculty account" : "Reactivate faculty account"}
            confirmation={active ? "I understand that this signs the faculty member out and clears all Head appointments." : undefined} />
        </Card>
        <Card title="Research profile">
          <p className="break-words text-sm">{toInterests(faculty.researchInterests).join(", ") || "No research interests listed."}</p>
          <ul className="mt-4 space-y-2">
            {faculty.researchCells.map(({ researchCell, isHead }) => <li key={researchCell.id} className="flex flex-wrap gap-2">
              <PortalLink href={`/admin/research-cells/${researchCell.id}`}>{researchCell.name}</PortalLink>
              {isHead && <StatusBadge tone="good" label="Head" />}
              {!researchCell.isActive && <StatusBadge tone="neutral" label="Inactive cell" />}
            </li>)}
          </ul>
          {!faculty.researchCells.length && <p className="mt-3 text-sm text-muted">No research cell affiliations.</p>}
          <div className="mt-4"><PortalLink href="/admin/research-cells">Manage affiliations in research cells</PortalLink></div>
        </Card>
      </div>
    </DashboardShell>
  );
}

export default function Page(props: PageProps<"/admin/faculty/[id]">) {
  return <Suspense fallback={<DashboardLoading />}><Content {...props} /></Suspense>;
}
