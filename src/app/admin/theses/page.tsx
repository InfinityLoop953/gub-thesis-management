import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { authInputClass, authSubmitClass } from "@/components/auth/form-styles";
import { PortalLink } from "@/components/research-cells/Details";
import { Card, EmptyState } from "@/components/student/ui";
import { SEMESTER_LABELS } from "@/lib/academic-periods/schedule";
import { requireRole } from "@/lib/auth/dal";
import { listAdminTheses } from "@/lib/continuing-theses/queries";

export const metadata = { title: "Continuing theses" };

async function Content({ searchParams }: PageProps<"/admin/theses">) {
  const user = await requireRole("ADMIN");
  const { q, state } = await searchParams;
  const search = typeof q === "string" ? q.trim().slice(0, 120) : "";
  const lifecycle = state === "all" || state === "ended" || state === "unavailable" ? state : "ongoing";
  const theses = await listAdminTheses(search, lifecycle);
  return <DashboardShell name={user.name} role={user.role} heading="Continuing theses">
    <div className="mt-6 space-y-5">
      <nav className="flex flex-wrap gap-4" aria-label="Thesis administration">
        <PortalLink href="/admin/dashboard">Administrator dashboard</PortalLink>
        <PortalLink href="/admin/theses/membership-changes">Membership transfer cases</PortalLink>
        <PortalLink href="/admin/theses/reassignments">Supervisor reassignments</PortalLink>
        <PortalLink href="/admin/theses/withdrawal-interventions">Withdrawal interventions</PortalLink>
      </nav>
      <Card title="Thesis records">
        <form className="mb-4 grid items-end gap-3 sm:grid-cols-[1fr_auto_auto]">
          <label>Team, supervisor or cell<input name="q" className={authInputClass} defaultValue={search} maxLength={120} /></label>
          <label>Status<select name="state" className={authInputClass} defaultValue={lifecycle}>
            <option value="ongoing">Ongoing</option><option value="ended">Ended</option><option value="all">All</option>
            <option value="unavailable">Unavailable supervisor</option>
          </select></label>
          <button className={authSubmitClass}>Filter</button>
        </form>
        {theses.length ? <ul className="divide-y divide-border">{theses.map(thesis => <li key={thesis.id} className="break-words py-3 text-sm">
          <PortalLink href={`/admin/theses/${thesis.id}`}>{thesis.team.name}</PortalLink>
          <p className="text-muted">{thesis.supervisorName} · {thesis.proposal.researchCellName} · {SEMESTER_LABELS[thesis.proposal.semester]} {thesis.proposal.academicYear}</p>
          {thesis.endedAt && <p className="text-muted">Ended</p>}
          {thesis.unavailable && <p className="text-danger">Assigned supervisor is unavailable</p>}
        </li>)}</ul> : <EmptyState title="No matching theses">Change the filters to view other records.</EmptyState>}
      </Card>
    </div>
  </DashboardShell>;
}

export default function Page(props: PageProps<"/admin/theses">) {
  return <Suspense fallback={<DashboardLoading />}><Content {...props} /></Suspense>;
}
