import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { FacultyDirectoryView } from "@/components/student/FacultyDirectoryView";
import { StudentNav } from "@/components/student/StudentNav";
import { StudentProfileMissing } from "@/components/student/StudentDashboardView";
import { requireRole } from "@/lib/auth/dal";
import { getFacultyDirectory } from "@/lib/students/faculty-directory";

export const metadata: Metadata = { title: "Faculty directory" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function FacultyDirectory({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireRole("STUDENT");
  const { q } = await searchParams;
  const data = await getFacultyDirectory(Array.isArray(q) ? q[0] : q);
  return (
    <DashboardShell
      name={user.name}
      role={user.role}
      heading="Faculty directory"
      nav={<StudentNav current="faculty" />}
    >
      {data ? <FacultyDirectoryView data={data} /> : <StudentProfileMissing />}
    </DashboardShell>
  );
}

export default function FacultyDirectoryPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <FacultyDirectory searchParams={searchParams} />
    </Suspense>
  );
}
