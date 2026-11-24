import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import {
  StudentDashboardView,
  StudentProfileMissing,
} from "@/components/student/StudentDashboardView";
import { StudentNav } from "@/components/student/StudentNav";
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
      {data ? <StudentDashboardView data={data} /> : <StudentProfileMissing />}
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
