import { inputText, numberIn } from "./mission-550-input";

const DAY = 86_400_000;
const fallbackZones = ["America/Los_Angeles", "America/New_York", "Europe/London", "Europe/Paris", "Asia/Kolkata", "Asia/Tokyo", "Australia/Sydney"];
export const TIME_ZONES = ["UTC", ...(Intl.supportedValuesOf?.("timeZone").filter((zone) => zone !== "UTC") ?? fallbackZones)];

function dateMs(text: string) {
  const match = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text);
  if (!match) throw new Error("Use dates in YYYY-MM-DD format.");
  const [, y, m, d] = match;
  const year = numberIn(y, 1900, 2200, "Year", true);
  const time = Date.UTC(year, Number(m) - 1, Number(d));
  if (isoDate(time) !== text) throw new Error("Enter a valid calendar date.");
  return time;
}
const isoDate = (value: number) => new Date(value).toISOString().slice(0, 10);

function formatter(zone: string) {
  if (!/^[A-Za-z0-9_+/-]{1,80}$/.test(zone)) throw new Error("Choose a supported IANA time zone.");
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    });
  } catch { throw new Error("Choose a supported IANA time zone."); }
}
function readParts(format: Intl.DateTimeFormat, ms: number) {
  const parts = Object.fromEntries(format.formatToParts(ms).map(({ type, value }) => [type, value]));
  return { date: parts.year + "-" + parts.month + "-" + parts.day, time: parts.hour + ":" + parts.minute + ":" + parts.second };
}
export function zonedTime(zone: string, ms: number) {
  const result = readParts(formatter(zone), ms);
  return { zone, ...result };
}

export function resolveWallTime(value: string, zone: string, choice: string) {
  const parts = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)(?::(\d\d))?$/.exec(value);
  if (!parts || !["Earlier occurrence", "Later occurrence"].includes(choice)) throw new Error("Enter a date and local time.");
  const [, date, h, m, s = "00"] = parts;
  const clock = h + ":" + m + ":" + s;
  const local = dateMs(date) + numberIn(h, 0, 23, "Hour", true) * 3600000 +
    numberIn(m, 0, 59, "Minute", true) * 60000 + numberIn(s, 0, 59, "Second", true) * 1000;
  const format = formatter(zone);
  const offsets = new Set<number>();
  // Sample both sides of offset changes, including sub-hour DST and date-line shifts.
  for (let hours = -48; hours <= 48; hours += 4) {
    const instant = local + hours * 3600000;
    const projected = readParts(format, instant);
    const [hour, minute, second] = projected.time.split(":").map(Number);
    const utc = Date.parse(projected.date + "T00:00:00Z") + ((hour * 60 + minute) * 60 + second) * 1000;
    offsets.add(utc - instant);
  }
  const matches = [...offsets].map((offset) => local - offset).filter((instant) => {
    const projected = readParts(format, instant);
    return projected.date === date && projected.time === clock;
  }).sort((a, b) => a - b);
  if (!matches.length) throw new Error("This local time does not exist because the zone’s clock moves forward. Choose another time.");
  return { instant: choice === "Later occurrence" ? matches.at(-1)! : matches[0], ambiguous: matches.length > 1 };
}

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function businessDays(values: Record<string, string>) {
  const start = dateMs(values.start);
  const weekend = new Set(values.weekend.toLowerCase().split(/[,\s]+/).filter(Boolean));
  if ([...weekend].some((day) => !WEEKDAYS.some((item) => item.toLowerCase() === day)) || weekend.size === 7) {
    throw new Error("Use three-letter weekend days, leaving at least one business day.");
  }
  const holidays = values.holidays.trim().split(/[,\s]+/).filter(Boolean);
  if (holidays.length > 500) throw new Error("Enter up to 500 holiday dates.");
  const holidaySet = new Set(holidays.map(dateMs));
  const describe = (value: number) => {
    const day = WEEKDAYS[new Date(value).getUTCDay()];
    const holiday = holidaySet.has(value);
    return { date: isoDate(value), day, status: holiday ? "Holiday" : weekend.has(day.toLowerCase()) ? "Weekend" : "Business day" };
  };
  const rows: ReturnType<typeof describe>[] = [];
  if (values.mode === "Count dates") {
    const end = dateMs(values.end);
    if (end < start || end - start > 3660 * DAY) throw new Error("Use an end date on or after the start within ten years.");
    for (let value = start; value <= end; value += DAY) rows.push(describe(value));
  } else {
    const days = numberIn(values.days, -2000, 2000, "Business days to add or subtract", true);
    let remaining = Math.abs(days), date = start;
    while (remaining) {
      if (rows.length >= 15_000) throw new Error("The offset spans too many calendar days.");
      date += Math.sign(days) * DAY;
      const row = describe(date);
      rows.push(row);
      if (row.status === "Business day") remaining--;
    }
  }
  const business = rows.filter((row) => row.status === "Business day").length;
  return { business, nonBusiness: rows.length - business, finalDate: rows.at(-1)?.date ?? isoDate(start), rows };
}

const encoder = new TextEncoder();
export function foldIcs(line: string) {
  let width = 0;
  let output = "";
  for (const glyph of line) {
    const length = encoder.encode(glyph).length;
    if (width + length > 75) { output += "\r\n "; width = 1; }
    output += glyph;
    width += length;
  }
  return output;
}
function calendarText(value: string, max: number) {
  if (value.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw new Error("A calendar field exceeds its limit or contains a control character.");
  return value.replaceAll("\\", "\\\\").replace(/\r\n?|\n/g, "\\n").replace(/[,;]/g, "\\$&");
}
function utcStamp(instant: number) {
  return new Date(instant).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function calendarEvent(values: Record<string, string>, now = Date.now(), uid = crypto.randomUUID()) {
  const start = resolveWallTime(values.start, values.zone, values.choice);
  const end = resolveWallTime(values.end, values.zone, values.choice);
  if (start.instant >= end.instant) throw new Error("Event end must be after event start.");
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ToolQube//Calendar Event Generator//EN", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT", "UID:" + uid + "@toolqube.local", "DTSTAMP:" + utcStamp(now),
    "DTSTART:" + utcStamp(start.instant), "DTEND:" + utcStamp(end.instant),
    "SUMMARY:" + calendarText(inputText(values.title.trim(), 256), 256),
  ];
  if (values.description) lines.push("DESCRIPTION:" + calendarText(values.description, 4096));
  if (values.location) lines.push("LOCATION:" + calendarText(values.location, 256));
  if (values.reminder.trim()) {
    const minutes = numberIn(values.reminder, 0, 10080, "Reminder in minutes", true);
    lines.push("BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:" + (minutes ? "-PT" + minutes + "M" : "PT0M"),
      "DESCRIPTION:" + calendarText(values.title.trim(), 256), "END:VALARM");
  }
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.map(foldIcs).join("\r\n") + "\r\n";
}
