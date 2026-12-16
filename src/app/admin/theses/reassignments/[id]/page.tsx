import { Suspense } from "react";
import { notFound } from "next/navigation";
import { cancelReassignment } from "@/actions/thesis-interventions";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { authInputClass } from "@/components/auth/form-styles";
import { AcademicForm } from "@/components/continuing-theses/AcademicForm";
import { ReassignmentDetails } from "@/components/continuing-theses/ReassignmentCases";
import { PortalLink } from "@/components/research-cells/Details";
import { Card } from "@/components/student/ui";
import { requireRole } from "@/lib/auth/dal";
import { getReassignment } from "@/lib/continuing-theses/intervention-queries";

export const metadata = { title: "Manage supervisor reassignment" };

async function Content({ params }: PageProps<"/admin/theses/reassignments/[id]">) {
  const user = await requireRole("ADMIN");
  const { id } = await params;
  const detail = await getReassignment(id, { role: "ADMIN", id: user.id });
  if (!detail) notFound();
  return <DashboardShell name={user.name} role={user.role} heading="Manage supervisor reassignment">
    <div className="mt-6 space-y-5">
      <nav className="flex flex-wrap gap-4" aria-label="Reassignment">
        <PortalLink href="/admin/theses/reassignments">Reassignment cases</PortalLink>
        <PortalLink href={`/admin/theses/${detail.row.thesis.id}`}>Thesis record</PortalLink>
      </nav>
      <ReassignmentDetails detail={detail} />
      {detail.row.status === "PENDING" && <Card title="Cancel reassignment">
        <AcademicForm action={cancelReassignment.bind(null, id)} submit="Cancel reassignment case">
          <label className="block">Cancellation reason<textarea className={authInputClass} name="reason" required maxLength={2000} rows={3} /></label>
        </AcademicForm>
      </Card>}
    </div>
  </DashboardShell>;
}

export default function Page(props: PageProps<"/admin/theses/reassignments/[id]">) {
  return <Suspense fallback={<DashboardLoading />}><Content {...props} /></Suspense>;
}
