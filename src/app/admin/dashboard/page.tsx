import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PendingRegistrations } from "@/components/admin/PendingRegistrations";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { getAdminDashboard } from "@/lib/admin/registrations";

export const metadata: Metadata = { title: "Administrator dashboard" };

async function AdminDashboard() {
  const { adminName, total, approved, pending } = await getAdminDashboard();
  const summary = [
    { label: "Total registered students", value: total },
    { label: "Awaiting verification", value: pending.length },
    { label: "Approved students", value: approved },
  ];

  return (
    <DashboardShell name={adminName} role="ADMIN" heading="Student account verification">
      <nav aria-label="Administrator tools" className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-brand">
        <Link href="/admin/eligibility" prefetch={false} className="underline underline-offset-4">Thesis eligibility settings</Link>
        <Link href="/admin/academic-periods" prefetch={false} className="underline underline-offset-4">Academic periods</Link>
        <Link href="/admin/research-cells" prefetch={false} className="underline underline-offset-4">Research cells</Link>
        <Link href="/admin/faculty" prefetch={false} className="underline underline-offset-4">Manage faculty</Link>
        <Link href="/admin/theses" prefetch={false} className="underline underline-offset-4">Continuing theses</Link>
      </nav>
      <dl className="mt-6 grid gap-3 sm:grid-cols-3">
        {summary.map(({ label, value }) => (
          <div key={label} className="rounded-lg border border-border bg-white p-4">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <PendingRegistrations registrations={pending} />
    </DashboardShell>
  );
}

export default function AdminDashboardPage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <AdminDashboard />
    </Suspense>
  );
}
