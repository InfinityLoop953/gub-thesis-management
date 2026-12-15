import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { Card, EmptyState, linkButtonClass, StatusBadge } from "@/components/student/ui";
import { listAcademicPeriods } from "@/lib/academic-periods/periods";
import { SEMESTER_LABELS } from "@/lib/academic-periods/schedule";
import { requireRole } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Academic periods" };

const STATUS = { CURRENT: "Current", DRAFT: "Draft", ARCHIVED: "Archived" };

async function AcademicPeriods({ searchParams }: PageProps<"/admin/academic-periods">) {
  const admin = await requireRole("ADMIN");
  const [{ result }, periods] = await Promise.all([searchParams, listAcademicPeriods().catch(() => null)]);
  const current = periods?.find((period) => period.status === "CURRENT");
  const ordered = periods && current ? [current, ...periods.filter((period) => period.id !== current.id)] : periods;

  return (
    <DashboardShell name={admin.name} role={admin.role} heading="Academic periods">
      <div className="my-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/admin/dashboard" prefetch={false} className="text-sm font-medium text-brand underline underline-offset-4">
          Back to Administrator dashboard
        </Link>
        {periods && <Link href="/admin/academic-periods/new" prefetch={false} className={linkButtonClass}>New academic period</Link>}
      </div>
      {result === "published" && <p role="status" className="mb-4 text-sm text-brand">Academic period published.</p>}
      {result === "archived" && <p role="status" className="mb-4 text-sm text-brand">Academic period archived.</p>}
      <Card title="Period history">
        {!ordered ? <p role="alert" className="text-sm text-danger">Academic periods are temporarily unavailable.</p> :
          ordered.length === 0 ? <EmptyState title="No academic periods">Create a draft to start setting the schedule.</EmptyState> :
          <>
            {!current && <p className="mb-3 text-sm text-muted">There is no current academic period.</p>}
            <ul className="divide-y divide-border">
              {ordered.map((period) => {
                const label = `${SEMESTER_LABELS[period.semester]} ${period.academicYear}`;
                const action = period.status === "ARCHIVED" ? "View details" : "Manage";
                return <li key={period.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{label}</span>
                    <StatusBadge label={STATUS[period.status]} tone={period.status === "CURRENT" ? "good" : "neutral"} />
                  </div>
                  <Link href={`/admin/academic-periods/${period.id}/edit`} prefetch={false}
                    aria-label={`${action} for ${label}`} className="text-sm font-medium text-brand underline underline-offset-4">{action}</Link>
                </li>;
              })}
            </ul>
          </>
        }
      </Card>
    </DashboardShell>
  );
}

export default function AcademicPeriodsPage(props: PageProps<"/admin/academic-periods">) {
  return <Suspense fallback={<DashboardLoading />}><AcademicPeriods {...props} /></Suspense>;
}
