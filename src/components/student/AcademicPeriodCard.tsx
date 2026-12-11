import "server-only";

import { PeriodSchedule } from "@/components/academic-periods/PeriodSchedule";
import { Card, StatusBadge } from "@/components/student/ui";
import { getCurrentAcademicPeriod } from "@/lib/academic-periods/periods";
import { SEMESTER_LABELS } from "@/lib/academic-periods/schedule";

export async function AcademicPeriodCard() {
  const period = await getCurrentAcademicPeriod().catch(() => undefined);

  return (
    <Card title="Academic period" badge={period &&
      <StatusBadge label={`${SEMESTER_LABELS[period.semester]} ${period.academicYear}`} tone="neutral" />}>
      {period === undefined ? (
        <p role="status" className="text-sm text-muted">The academic period schedule is temporarily unavailable.</p>
      ) : period === null ? (
        <p className="text-sm text-muted">No current academic period has been published.</p>
      ) : (
        <PeriodSchedule schedule={period} now={new Date()} />
      )}
      <p className="mt-4 text-sm text-muted">
        These dates are for the upcoming revised thesis workflow. Supervisor applications still follow the prototype rules.
      </p>
    </Card>
  );
}
