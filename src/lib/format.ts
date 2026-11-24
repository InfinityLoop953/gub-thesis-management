import { DISPLAY_TIME_ZONE } from "@/config/academic";

const DATE_TIME = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: DISPLAY_TIME_ZONE,
});

export function formatDateTime(date: Date) {
  return DATE_TIME.format(date);
}
