import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { changeAcademicPeriodStatus, saveAcademicPeriod } from "@/actions/academic-periods";
import { PeriodSchedule } from "@/components/academic-periods/PeriodSchedule";
import { AcademicPeriodForm, AcademicPeriodStatusForm } from "@/components/admin/AcademicPeriodForm";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { Card, StatusBadge } from "@/components/student/ui";
import { getAcademicPeriod, getCurrentPeriodSelection } from "@/lib/academic-periods/periods";
import { formatDhakaDateTimeForEdit, SEMESTER_LABELS } from "@/lib/academic-periods/schedule";
import { requireRole } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Manage academic period" };

async function ManagePeriod({ params, searchParams }: PageProps<"/admin/academic-periods/[id]/edit">) {
  const admin = await requireRole("ADMIN");
  const [{ id }, { result }] = await Promise.all([params, searchParams]);
  if (!/^[a-z0-9]{20,40}$/.test(id)) notFound();
  const period = await getAcademicPeriod(id);
  if (!period) notFound();
  const archived = period.status === "ARCHIVED";
  const current = period.status === "CURRENT";
  const selection = archived ? null : await getCurrentPeriodSelection();
  const incumbent = selection?.current && !current ? await getAcademicPeriod(selection.current.id) : null;
  const currentLabel = incumbent ? `${SEMESTER_LABELS[incumbent.semester]} ${incumbent.academicYear}` : undefined;
  const target = { id, updatedAt: period.updatedAt.getTime() };
  const editableDate = (date: Date | null) => date ? formatDhakaDateTimeForEdit(date) : "";

  return (
    <DashboardShell name={admin.name} role={admin.role} heading={`${SEMESTER_LABELS[period.semester]} ${period.academicYear}`}>
      <div className="my-5">
        <Link href="/admin/academic-periods" prefetch={false} className="text-sm font-medium text-brand underline underline-offset-4">
          Back to Academic periods
        </Link>
      </div>
      {(result === "created" || result === "saved") &&
        <p role="status" className="mb-4 text-sm text-brand">{result === "created" ? "Draft created." : "Academic period saved."}</p>}
      <div className="space-y-4">
        <Card title="Period schedule" badge={<StatusBadge label={archived ? "Archived" : current ? "Current" : "Draft"} tone={current ? "good" : "neutral"} />}>
          {archived ? <PeriodSchedule schedule={period} /> :
            <AcademicPeriodForm key={target.updatedAt} action={saveAcademicPeriod.bind(null, target)} current={current}
              initialValues={{
                semester: period.semester, academicYear: String(period.academicYear),
                teamFormationOpensAt: editableDate(period.teamFormationOpensAt),
                teamFormationClosesAt: editableDate(period.teamFormationClosesAt),
                teamReorganizationDeadlineAt: editableDate(period.teamReorganizationDeadlineAt),
                proposalSubmissionOpensAt: editableDate(period.proposalSubmissionOpensAt),
                proposalSubmissionClosesAt: editableDate(period.proposalSubmissionClosesAt),
              }} />}
        </Card>
        {selection && <Card title={current ? "Archive period" : "Publication"}>
          <AcademicPeriodStatusForm operation={current ? "archive" : "publish"} currentLabel={currentLabel}
            action={changeAcademicPeriodStatus.bind(null, current ? "archive" : "publish", target, selection)} />
        </Card>}
      </div>
    </DashboardShell>
  );
}

export default function ManageAcademicPeriodPage(props: PageProps<"/admin/academic-periods/[id]/edit">) {
  return <Suspense fallback={<DashboardLoading />}><ManagePeriod {...props} /></Suspense>;
}
