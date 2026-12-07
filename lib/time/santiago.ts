// Dates are stored in UTC and written in Santiago time (RB-13). A date field gives the wall
// clock of Santiago without a zone, for example "2026-12-10T09:30".
const ZONE = "America/Santiago";
const LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;
const HOUR = 3_600_000;

const clock = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

// The wall clock of Santiago at an instant, written like the field: "2026-12-10T09:30:00".
function wallClock(instant: number): string {
  const parts: Record<string, string> = {};
  for (const part of clock.formatToParts(instant)) parts[part.type] = part.value;
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}`;
}

// The instant of a Santiago wall clock, or null when the text is not a real date and time or
// when the clock never showed it (the hour that the change to summer time skips). An hour that
// the change to winter time repeats takes its first occurrence.
export function santiagoToUtc(text: string): Date | null {
  const match = LOCAL.exec(text);
  if (!match) return null;
  const [year, month, day, hour, minute, second] = match.slice(1).map((part) => Number(part ?? 0));
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const wanted = `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${String(second).padStart(2, "0")}`;
  // Santiago is at UTC-3 in summer and UTC-4 in winter: the instant is one of these two. A date
  // that does not exist ("02-30", "24:00", "09:60") shows another wall clock and is refused here.
  for (const offset of [3, 4]) {
    const instant = asUtc + offset * HOUR;
    if (wallClock(instant) === wanted) return new Date(instant);
  }
  return null;
}
