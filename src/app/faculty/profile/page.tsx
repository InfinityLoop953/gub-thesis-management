import { Suspense } from "react";
import { saveInterestsAction } from "@/actions/research-cells";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { authInputClass } from "@/components/auth/form-styles";
import { Facts, limitLabel, PortalLink, selectionLabel } from "@/components/research-cells/Details";
import { OrganizationForm } from "@/components/research-cells/OrganizationForm";
import { Card, EmptyState, StatusBadge } from "@/components/student/ui";
import { toInterests } from "@/lib/applications/applicant";
import { requireRole } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";

export const metadata = { title: "Faculty profile" };

async function Content() {
  const user = await requireRole("FACULTY");
  const faculty = await prisma.faculty.findUnique({
    where: { userId: user.id, user: { isActive: true } },
    select: {
      employeeCode: true, designation: true, department: true, researchInterests: true, minCgpa: true,
      maxSupervisionCapacity: true, revisedTeamLimit: true, selectionMethod: true,
      researchCells: { orderBy: { researchCell: { name: "asc" } }, select: {
        isHead: true, researchCell: { select: { id: true, name: true, isActive: true } },
      } },
    },
  });
  return (
    <DashboardShell role="FACULTY" name={user.name} heading="Faculty profile">
      <div className="mt-6 space-y-5">
        <PortalLink href="/faculty/dashboard">Faculty dashboard</PortalLink>
        {faculty ? <>
          <Card title="Institutional profile">
            <Facts items={[
              ["Name", user.name], ["Employee code", faculty.employeeCode], ["Designation", faculty.designation],
              ["Department", faculty.department], ["Legacy selection method", selectionLabel(faculty.selectionMethod)],
              ["Legacy minimum CGPA", faculty.selectionMethod === "MINIMUM_CGPA" ? faculty.minCgpa.toFixed(2) : "Not applicable"],
              ["Legacy capacity", `${faculty.maxSupervisionCapacity} teams`], ["Revised team limit", limitLabel(faculty.revisedTeamLimit)],
            ]} />
          </Card>
          <Card title="Research interests">
            <OrganizationForm action={saveInterestsAction} label="Save research interests">
              <label className="block space-y-1"><span>Research interests, one per line</span>
                <textarea className={authInputClass} name="interests" maxLength={1500} rows={5}
                  defaultValue={toInterests(faculty.researchInterests).join("\n")} />
              </label>
            </OrganizationForm>
          </Card>
          <Card title="Research cell affiliations">
            {faculty.researchCells.length ? <ul className="space-y-3">
              {faculty.researchCells.map(({ researchCell, isHead }) => <li key={researchCell.id} className="flex flex-wrap gap-2">
                <span className="break-words">{researchCell.name}</span>
                {researchCell.isActive && isHead && <StatusBadge tone="good" label="Head" />}
                {!researchCell.isActive && <StatusBadge tone="neutral" label="Inactive cell" />}
              </li>)}
            </ul> : <p className="text-sm text-muted">No research cell affiliations.</p>}
          </Card>
        </> : <EmptyState title="Faculty profile unavailable">Contact an Administrator to check your faculty profile.</EmptyState>}
      </div>
    </DashboardShell>
  );
}

export default function Page() {
  return <Suspense fallback={<DashboardLoading />}><Content /></Suspense>;
}
