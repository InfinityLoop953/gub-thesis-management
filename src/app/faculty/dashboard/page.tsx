import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { requireRole } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Faculty dashboard" };

async function FacultyDashboard() {
  const user = await requireRole("FACULTY");
  return <DashboardShell name={user.name} role={user.role} />;
}

export default function FacultyDashboardPage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <FacultyDashboard />
    </Suspense>
  );
}
