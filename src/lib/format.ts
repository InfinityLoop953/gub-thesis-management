import { DISPLAY_TIME_ZONE } from "@/config/academic";

const DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: DISPLAY_TIME_ZONE,
});

export function formatDateTime(date: Date) {
  return DATE_TIME.format(date);
}
export function formatAcademicPeriodName(period: { semester: string; academicYear: number }) {
  return `${period.semester[0]}${period.semester.slice(1).toLowerCase()} ${period.academicYear}`;
}
