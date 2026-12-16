import { Suspense } from "react";
import { notFound } from "next/navigation";
import { decideReassignment } from "@/actions/thesis-interventions";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { authInputClass } from "@/components/auth/form-styles";
import { AcademicForm } from "@/components/continuing-theses/AcademicForm";
import { ReassignmentDetails } from "@/components/continuing-theses/ReassignmentCases";
import { PortalLink, limitLabel } from "@/components/research-cells/Details";
import { Card } from "@/components/student/ui";
import { requireRole } from "@/lib/auth/dal";
import { getReassignment } from "@/lib/continuing-theses/intervention-queries";

export const metadata = { title: "Review supervisor reassignment" };

function DecisionFields() {
  return <>
    <label className="block">Decision explanation<textarea className={authInputClass} name="explanation" required maxLength={2000} rows={3} /></label>
    <label className="flex gap-2 text-sm"><input type="checkbox" name="consultation" value="yes" required />Appropriate offline academic consultation occurred.</label>
    <label className="flex gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" required />I confirm the academic decision.</label>
  </>;
}

async function Content({ params }: PageProps<"/faculty/review/reassignments/[id]">) {
  const user = await requireRole("FACULTY");
  const { id } = await params;
  const detail = await getReassignment(id, { role: "FACULTY", id: user.id });
  if (!detail) notFound();
  const action = decideReassignment.bind(null, id);
  return <DashboardShell name={user.name} role={user.role} heading="Review supervisor reassignment">
    <div className="mt-6 space-y-5">
      <PortalLink href="/faculty/review/reassignments">Reassignment cases</PortalLink>
      <ReassignmentDetails detail={detail} />
      {detail.status === "Pending" && <>
        <Card title="Approve and assign replacement">
          {detail.replacements.some(row => !row.blocker) ? <AcademicForm action={action} submit="Approve and reassign">
            <input name="decision" type="hidden" value="APPROVE" />
            <label className="block">Replacement supervisor<select className={authInputClass} name="replacement" defaultValue="" required>
              <option value="">Choose an eligible supervisor</option>
              {detail.replacements.map(row => <option key={row.id} value={row.id} disabled={Boolean(row.blocker)}>
                {row.name} · {row.workload} assigned · {limitLabel(row.limit)}{row.blocker ? ` · ${row.blocker}` : ""}
              </option>)}
            </select></label>
            <DecisionFields />
          </AcademicForm> : <p className="text-sm">No active affiliated replacement currently has an available supervision place.</p>}
        </Card>
        <Card title="Reject reassignment">
          <AcademicForm action={action} submit="Reject reassignment">
            <input name="decision" type="hidden" value="REJECT" />
            <DecisionFields />
          </AcademicForm>
        </Card>
      </>}
    </div>
  </DashboardShell>;
}

export default function Page(props: PageProps<"/faculty/review/reassignments/[id]">) {
  return <Suspense fallback={<DashboardLoading />}><Content {...props} /></Suspense>;
}
