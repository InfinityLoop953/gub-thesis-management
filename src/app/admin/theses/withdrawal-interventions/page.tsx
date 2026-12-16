import { Suspense } from "react";
import { grantWithdrawalClearance } from "@/actions/thesis-interventions";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { authInputClass, authSubmitClass } from "@/components/auth/form-styles";
import { AcademicForm } from "@/components/continuing-theses/AcademicForm";
import { PortalLink } from "@/components/research-cells/Details";
import { Card, EmptyState } from "@/components/student/ui";
import { formatDhakaDateTime } from "@/lib/academic-periods/schedule";
import { requireRole } from "@/lib/auth/dal";
import { listWithdrawalInterventions } from "@/lib/continuing-theses/intervention-queries";

export const metadata = { title: "Withdrawal interventions" };

async function Content({ searchParams }: PageProps<"/admin/theses/withdrawal-interventions">) {
  const user = await requireRole("ADMIN");
  const { code, view } = await searchParams;
  const search = typeof code === "string" ? code.trim().slice(0, 60) : "";
  const all = view === "history";
  const students = (await listWithdrawalInterventions(search)).filter(student => all || student.hold);
  return <DashboardShell name={user.name} role={user.role} heading="Withdrawal interventions">
    <div className="mt-6 space-y-5">
      <PortalLink href="/admin/theses">Continuing theses</PortalLink>
      <form className="flex flex-wrap items-end gap-3">
        <label>Student code<input name="code" className={authInputClass} defaultValue={search} maxLength={60} /></label>
        <label>View<select name="view" className={authInputClass} defaultValue={all ? "history" : "required"}>
          <option value="required">Clearance required</option><option value="history">All withdrawal history</option>
        </select></label>
        <button className={`${authSubmitClass} sm:w-auto`}>Filter</button>
      </form>
      {students.length ? students.map(student => <Card key={student.id} title={`${student.user.name} · ${student.studentCode}`}>
        <p className="text-sm font-medium">{student.hold ? "Clearance required" : "No current intervention"}</p>
        <ul className="my-3 divide-y divide-border">
          {student.continuingParticipation.map(row => <li key={row.id} className="space-y-1 break-words py-2 text-sm">
            {row.thesis.team.name}{row.endedAt && ` · ${formatDhakaDateTime(row.endedAt)}`}
            {row.withdrawal && <p className="whitespace-pre-wrap">{row.withdrawal.reason} · Recorded by {row.withdrawal.administrator.name}</p>}
            {row.clearance && <p className="whitespace-pre-wrap">Clearance by {row.clearance.administrator.name} · {formatDhakaDateTime(row.clearance.clearedAt)} · {row.clearance.reason}</p>}
          </li>)}
        </ul>
        {student.hold && <AcademicForm action={grantWithdrawalClearance.bind(null, student.id, student.hold)} submit="Record clearance">
          <label className="block">Clearance reason<textarea className={authInputClass} name="reason" required maxLength={2000} rows={3} /></label>
        </AcademicForm>}
      </Card>) : <EmptyState title="No matching withdrawal records">Change the filters to inspect other records.</EmptyState>}
    </div>
  </DashboardShell>;
}

export default function Page(props: PageProps<"/admin/theses/withdrawal-interventions">) {
  return <Suspense fallback={<DashboardLoading />}><Content {...props} /></Suspense>;
}
