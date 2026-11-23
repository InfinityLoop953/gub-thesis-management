import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { requireRole } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Student dashboard" };

async function StudentDashboard() {
  const user = await requireRole("STUDENT");
  return <DashboardShell name={user.name} role={user.role} />;
}

export default function StudentDashboardPage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <StudentDashboard />
    </Suspense>
  );
}
