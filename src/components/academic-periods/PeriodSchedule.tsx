import { StatusBadge } from "@/components/student/ui";
import {
  formatDhakaDateTimeForEdit, getActivityWindowState, getReorganizationDeadlineState,
  type PeriodSchedule as Schedule,
} from "@/lib/academic-periods/schedule";

const LABELS = {
  UPCOMING: "Upcoming",
  OPEN: "Open",
  CLOSED: "Closed",
  PENDING: "Deadline pending",
  PASSED: "Deadline passed",
  NOT_SCHEDULED: "Not scheduled",
} as const;

function ScheduleTime({ date }: { date: Date | null }) {
  if (!date) return <span className="text-muted">Not scheduled</span>;
  return <time dateTime={date.toISOString()}>{formatDhakaDateTimeForEdit(date).replace("T", " ")}</time>;
}

export function PeriodSchedule({ schedule, now }: { schedule: Schedule; now?: Date }) {
  const windows = [
    ["Team formation", schedule.teamFormationOpensAt, schedule.teamFormationClosesAt],
    ["Proposal submission", schedule.proposalSubmissionOpensAt, schedule.proposalSubmissionClosesAt],
  ] as const;
  const deadline = schedule.teamReorganizationDeadlineAt;
  return (
    <>
      <p className="mb-3 text-sm text-muted">All times are Asia/Dhaka.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        {windows.map(([label, opening, closing]) => {
          const state = now && getActivityWindowState(opening, closing, now);
          return <div key={label} className="space-y-2 rounded-md bg-background p-3">
            <h3 className="text-sm font-semibold">{label}</h3>
            {state && <StatusBadge label={LABELS[state]} tone={state === "OPEN" ? "good" : "neutral"} />}
            <dl className="space-y-1 text-sm">
              <div><dt className="text-muted">Opens</dt><dd><ScheduleTime date={opening} /></dd></div>
              <div><dt className="text-muted">Closes</dt><dd><ScheduleTime date={closing} /></dd></div>
            </dl>
          </div>;
        })}
        <div className="space-y-2 rounded-md bg-background p-3">
          <h3 className="text-sm font-semibold">Team reorganization</h3>
          {now && <StatusBadge label={LABELS[getReorganizationDeadlineState(deadline, now)]} tone="neutral" />}
          <dl className="text-sm">
            <div><dt className="text-muted">Deadline</dt><dd><ScheduleTime date={deadline} /></dd></div>
          </dl>
        </div>
      </div>
    </>
  );
}
