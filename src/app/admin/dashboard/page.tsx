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
      <Link href="/admin/eligibility" prefetch={false} className="mt-4 inline-block text-sm font-medium text-brand underline underline-offset-4">
        Thesis eligibility settings
      </Link>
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
