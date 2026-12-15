import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { Facts, PortalLink } from "@/components/research-cells/Details";
import { requireRole } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Faculty dashboard" };

async function FacultyDashboard() {
  const user = await requireRole("FACULTY");
  return <DashboardShell name={user.name} role={user.role}>
    <section className="mt-8 space-y-4 rounded-lg border border-border bg-white p-6">
      <Facts items={[["Signed in as", user.name], ["Role", "Faculty"]]} />
      <PortalLink href="/faculty/profile">Faculty profile and research cell affiliations</PortalLink>
    </section>
  </DashboardShell>;
}

export default function FacultyDashboardPage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <FacultyDashboard />
    </Suspense>
  );
}
