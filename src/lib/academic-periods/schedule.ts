export const SEMESTER_LABELS = {
  SPRING: "Spring",
  SUMMER: "Summer",
  FALL: "Fall",
} as const;

export type Semester = keyof typeof SEMESTER_LABELS;

const DHAKA = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Dhaka",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function dhakaWallTime(date: Date) {
  return DHAKA.format(date).replace(" ", "T");
}

export function formatDhakaDateTimeForEdit(date: Date) {
  return dhakaWallTime(date).slice(0, 16);
}

export function formatDhakaDateTime(date: Date) {
  return formatDhakaDateTimeForEdit(date).replace("T", " ") + " (Asia/Dhaka)";
}

export function parseDhakaDateTime(value: string): Date | null {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const wallTime = value + ":00";
  const wallMs = Date.parse(wallTime + "Z");
  if (!Number.isFinite(wallMs) || new Date(wallMs).toISOString().slice(0, 19) !== wallTime) return null;

  // Probe both sides of the local day to account for historical offset changes.
  const dayMs = 86_400_000;
  const candidates = new Set<number>();
  for (const probe of [wallMs - dayMs, wallMs, wallMs + dayMs]) {
    const offset = Date.parse(dhakaWallTime(new Date(probe)) + "Z") - probe;
    const instant = wallMs - offset;
    if (Number.isFinite(instant) && dhakaWallTime(new Date(instant)) === wallTime) candidates.add(instant);
  }
  if (candidates.size !== 1) return null;
  return new Date([...candidates][0]);
}

export const SCHEDULE_FIELDS = [
  "teamFormationOpensAt",
  "teamFormationClosesAt",
  "teamReorganizationDeadlineAt",
  "proposalSubmissionOpensAt",
  "proposalSubmissionClosesAt",
] as const;

type ScheduleField = (typeof SCHEDULE_FIELDS)[number];
export type PeriodSchedule = Record<ScheduleField, Date | null>;
export type PeriodInput = { academicYear: unknown; semester: unknown } & Partial<Record<ScheduleField, unknown>>;
export type PeriodErrors = Partial<Record<keyof PeriodInput, string>>;

export function validateSchedule(schedule: PeriodSchedule, complete: boolean): PeriodErrors {
  const errors: PeriodErrors = {};
  for (const field of SCHEDULE_FIELDS) {
    const value = schedule[field];
    if (complete && value === null) errors[field] = "Enter a date and time.";
    if (value && (!Number.isFinite(value.getTime()) ||
        parseDhakaDateTime(formatDhakaDateTimeForEdit(value))?.getTime() !== value.getTime())) {
      errors[field] = "Enter an unambiguous Asia/Dhaka date and time to the minute.";
    }
  }
  for (const [opening, closing] of [
    ["teamFormationOpensAt", "teamFormationClosesAt"],
    ["proposalSubmissionOpensAt", "proposalSubmissionClosesAt"],
  ] as const) {
    if (schedule[opening] && schedule[closing] && schedule[opening] >= schedule[closing]) {
      errors[closing] = "Closing must be later than opening.";
    }
  }
  return errors;
}

export function validatePeriod(input: PeriodInput, complete: boolean) {
  const errors: PeriodErrors = {};
  const academicYear = typeof input.academicYear === "number" || typeof input.academicYear === "string"
    ? String(input.academicYear)
    : "";
  const semester = input.semester;
  if (!/^[1-9]\d{3}$/.test(academicYear)) errors.academicYear = "Enter a four-digit calendar year.";
  if (typeof semester !== "string" || !Object.hasOwn(SEMESTER_LABELS, semester)) {
    errors.semester = "Select Spring, Summer or Fall.";
  }

  const schedule: PeriodSchedule = {
    teamFormationOpensAt: null,
    teamFormationClosesAt: null,
    teamReorganizationDeadlineAt: null,
    proposalSubmissionOpensAt: null,
    proposalSubmissionClosesAt: null,
  };
  for (const field of SCHEDULE_FIELDS) {
    const value = input[field];
    if (value === undefined || value === null || value === "") continue;
    schedule[field] = typeof value === "string" ? parseDhakaDateTime(value) : null;
    if (!schedule[field]) errors[field] = "Enter a valid Asia/Dhaka date and time.";
  }
  const fieldErrors = { ...validateSchedule(schedule, complete), ...errors };
  if (Object.keys(fieldErrors).length) return { ok: false, errors: fieldErrors } as const;
  return {
    ok: true,
    data: { academicYear: Number(academicYear), semester: semester as Semester, ...schedule },
  } as const;
}

export function getActivityWindowState(opensAt: Date | null, closesAt: Date | null, now: Date) {
  if (!opensAt || !closesAt) return "NOT_SCHEDULED";
  if (now < opensAt) return "UPCOMING";
  if (now < closesAt) return "OPEN";
  return "CLOSED";
}

export function getReorganizationDeadlineState(deadline: Date | null, now: Date) {
  if (!deadline) return "NOT_SCHEDULED";
  return now < deadline ? "PENDING" : "PASSED";
}
