const SANTIAGO = new Intl.DateTimeFormat("en-GB", {
  timeZone: "America/Santiago",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

// An instant as the wall clock of Santiago shows it: `dd-mm-yyyy hh:mm`. The database keeps UTC;
// people read Santiago. Empty when the value is not a date.
export function formatSantiago(instant: string | Date) {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    SANTIAGO.formatToParts(date).find((entry) => entry.type === type)?.value ?? "";
  return `${part("day")}-${part("month")}-${part("year")} ${part("hour")}:${part("minute")}`;
}
