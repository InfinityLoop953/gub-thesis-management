import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { AcademicPeriodCard } from "@/components/student/AcademicPeriodCard";
import {
  StudentDashboardView,
  StudentProfileMissing,
} from "@/components/student/StudentDashboardView";
import { StudentNav } from "@/components/student/StudentNav";
import { PortalLink } from "@/components/research-cells/Details";
import { requireRole } from "@/lib/auth/dal";
import { getStudentDashboard } from "@/lib/students/dashboard";

export const metadata: Metadata = { title: "Student dashboard" };

async function StudentDashboard() {
  const user = await requireRole("STUDENT");
  const data = await getStudentDashboard();
  return (
    <DashboardShell
      name={user.name}
      role={user.role}
      nav={<StudentNav current="dashboard" />}
    >
      <div className="space-y-5">
        {data ? <StudentDashboardView data={data} /> : <StudentProfileMissing />}
        <div className="rounded-lg border border-border bg-white p-4 text-sm">
          <PortalLink href="/student/proposals">Check proposal readiness and status</PortalLink>
        </div>
        <Suspense fallback={<p role="status" className="text-sm text-muted">Loading academic period…</p>}>
          <AcademicPeriodCard />
        </Suspense>
      </div>
    </DashboardShell>
  );
}

export default function StudentDashboardPage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <StudentDashboard />
    </Suspense>
  );
}
