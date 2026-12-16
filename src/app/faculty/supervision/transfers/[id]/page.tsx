import { Suspense } from "react";
import { notFound } from "next/navigation";
import { decideTransfer } from "@/actions/continuing-theses";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { authInputClass } from "@/components/auth/form-styles";
import { AcademicForm } from "@/components/continuing-theses/AcademicForm";
import { TransferDetails } from "@/components/continuing-theses/TransferCases";
import { PortalLink } from "@/components/research-cells/Details";
import { Card } from "@/components/student/ui";
import { requireRole } from "@/lib/auth/dal";
import { getTransferCase } from "@/lib/continuing-theses/transfer-queries";

export const metadata = { title: "Review membership transfer" };

async function Content({ params }: PageProps<"/faculty/supervision/transfers/[id]">) {
  const user = await requireRole("FACULTY");
  const { id } = await params;
  const change = await getTransferCase(id, { role: "FACULTY", id: user.id });
  if (!change) notFound();
  const awaiting = change.displayStatus === "Pending" && change.decisions.some(row => row.supervisor.user.id === user.id && row.status === "PENDING");
  const action = decideTransfer.bind(null, id);
  return <DashboardShell name={user.name} role={user.role} heading="Review membership transfer">
    <div className="mt-6 space-y-5">
      <PortalLink href="/faculty/supervision">Confirmed supervision</PortalLink>
      <TransferDetails change={change} />
      {awaiting && <>
        <Card title="Approve transfer">
          <AcademicForm action={action} submit="Record approval">
            <input type="hidden" name="decision" value="APPROVED" />
            <label className="flex gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" required />I approve the proposed transfer and leadership plan.</label>
          </AcademicForm>
        </Card>
        <Card title="Reject transfer">
          <AcademicForm action={action} submit="Record rejection">
            <input type="hidden" name="decision" value="REJECTED" />
            <label className="block">Rejection feedback<textarea name="feedback" className={authInputClass} required maxLength={2000} rows={3} /></label>
            <label className="flex gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" required />I confirm rejection of this transfer.</label>
          </AcademicForm>
        </Card>
      </>}
    </div>
  </DashboardShell>;
}

export default function Page(props: PageProps<"/faculty/supervision/transfers/[id]">) {
  return <Suspense fallback={<DashboardLoading />}><Content {...props} /></Suspense>;
}
