import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { NewApplicationView } from "@/components/student/ApplicationsView";
import { StudentNav } from "@/components/student/StudentNav";
import { getApplicationFormData } from "@/lib/applications/queries";
import { requireRole } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Apply to a supervisor" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function NewApplication({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireRole("STUDENT");
  const { faculty } = await searchParams;
  const data = await getApplicationFormData(Array.isArray(faculty) ? faculty[0] : faculty);
  return (
    <DashboardShell
      name={user.name}
      role={user.role}
      heading="Apply to a supervisor"
      nav={<StudentNav current="applications" />}
    >
      <NewApplicationView data={data} />
    </DashboardShell>
  );
}

export default function NewApplicationPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <NewApplication searchParams={searchParams} />
    </Suspense>
  );
}
