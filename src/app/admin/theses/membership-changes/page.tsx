import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { authInputClass, authSubmitClass } from "@/components/auth/form-styles";
import { TransferList } from "@/components/continuing-theses/TransferCases";
import { PortalLink } from "@/components/research-cells/Details";
import { Card } from "@/components/student/ui";
import { requireRole } from "@/lib/auth/dal";
import { listAdminTransfers, transferStatus } from "@/lib/continuing-theses/transfer-queries";

export const metadata = { title: "Membership transfer cases" };
const filters = ["All", "Pending", "Ready", "Stale", "Rejected", "Cancelled", "Executed"];

async function Content({ searchParams }: PageProps<"/admin/theses/membership-changes">) {
  const user = await requireRole("ADMIN");
  const { status } = await searchParams;
  const selected = typeof status === "string" && filters.includes(status) ? status : "All";
  const cases = await listAdminTransfers();
  return <DashboardShell name={user.name} role={user.role} heading="Membership transfer cases">
    <div className="mt-6 space-y-5">
      <PortalLink href="/admin/theses">Continuing theses</PortalLink>
      <Card title="Transfer queue">
        <form className="mb-3 flex flex-wrap items-end gap-3">
          <label>Status<select name="status" className={authInputClass} defaultValue={selected}>
            {filters.map(value => <option key={value}>{value}</option>)}
          </select></label>
          <button className={`${authSubmitClass} sm:w-auto`}>Filter</button>
        </form>
        <TransferList cases={selected === "All" ? cases : cases.filter(row => transferStatus(row) === selected)} base="/admin/theses/membership-changes" />
      </Card>
    </div>
  </DashboardShell>;
}

export default function Page(props: PageProps<"/admin/theses/membership-changes">) {
  return <Suspense fallback={<DashboardLoading />}><Content {...props} /></Suspense>;
}
