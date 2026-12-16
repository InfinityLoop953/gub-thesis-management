import { Suspense } from "react";
import { notFound } from "next/navigation";
import { resolveTransfer } from "@/actions/continuing-theses";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { authInputClass } from "@/components/auth/form-styles";
import { AcademicForm } from "@/components/continuing-theses/AcademicForm";
import { TransferDetails } from "@/components/continuing-theses/TransferCases";
import { PortalLink } from "@/components/research-cells/Details";
import { Card } from "@/components/student/ui";
import { requireRole } from "@/lib/auth/dal";
import { getTransferCase } from "@/lib/continuing-theses/transfer-queries";

export const metadata = { title: "Manage membership transfer" };

async function Content({ params }: PageProps<"/admin/theses/membership-changes/[id]">) {
  const user = await requireRole("ADMIN");
  const { id } = await params;
  const change = await getTransferCase(id, { role: "ADMIN", id: user.id });
  if (!change) notFound();
  const action = resolveTransfer.bind(null, id);
  return <DashboardShell name={user.name} role={user.role} heading="Manage membership transfer">
    <div className="mt-6 space-y-5">
      <PortalLink href="/admin/theses/membership-changes">Membership transfer cases</PortalLink>
      <TransferDetails change={change} />
      {change.displayStatus === "Ready" && <Card title="Execute approved transfer">
        <AcademicForm action={action} submit="Execute transfer">
          <input type="hidden" name="intent" value="execute" />
          <label className="flex gap-2 text-sm"><input name="confirm" type="checkbox" value="yes" required />I confirm this will move the student and apply the approved leadership plan.</label>
        </AcademicForm>
      </Card>}
      {change.status === "PENDING" && <Card title="Cancel case">
        <AcademicForm action={action} submit="Cancel transfer case">
          <input type="hidden" name="intent" value="cancel" />
          <label className="block">Cancellation reason<textarea className={authInputClass} name="reason" rows={3} required maxLength={2000} /></label>
        </AcademicForm>
      </Card>}
    </div>
  </DashboardShell>;
}

export default function Page(props: PageProps<"/admin/theses/membership-changes/[id]">) {
  return <Suspense fallback={<DashboardLoading />}><Content {...props} /></Suspense>;
}
