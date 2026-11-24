import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { ApplicationsView } from "@/components/student/ApplicationsView";
import { StudentNav } from "@/components/student/StudentNav";
import { StudentProfileMissing } from "@/components/student/StudentDashboardView";
import { getMyApplications } from "@/lib/applications/queries";
import { requireRole } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "My applications" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function MyApplications({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireRole("STUDENT");
  const [{ submitted }, data] = await Promise.all([searchParams, getMyApplications()]);
  return (
    <DashboardShell
      name={user.name}
      role={user.role}
      heading="My applications"
      nav={<StudentNav current="applications" />}
    >
      {data.hasProfile ? (
        <ApplicationsView
          groupName={data.groupName}
          applications={data.applications}
          submitted={submitted === "1"}
        />
      ) : (
        <StudentProfileMissing />
      )}
    </DashboardShell>
  );
}

export default function MyApplicationsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <MyApplications searchParams={searchParams} />
    </Suspense>
  );
}
