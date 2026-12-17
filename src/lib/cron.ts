const fields = [
  { label: "Minute", min: 0, max: 59 },
  { label: "Hour", min: 0, max: 23 },
  { label: "Day of month", min: 1, max: 31 },
  { label: "Month", min: 1, max: 12 },
  { label: "Weekday (Sunday = 0)", min: 0, max: 7 },
];

export function parseCron(expression: string, reference: Date, count = 5) {
  const parts = expression.trim().split(/\s+/);
  if (expression.length > 256 || parts.length !== 5 || !Number.isFinite(reference.getTime()) || !Number.isInteger(count) || count < 1 || count > 20) {
    throw new Error("Enter five cron fields, a valid reference time and a count from 1 to 20.");
  }
  const values = fields.map(({ label, min, max }, index) => {
    const set = new Set<number>();
    for (const item of parts[index].split(",")) {
      const match = /^(?:(\*)|(\d{1,2})(?:-(\d{1,2}))?)(?:\/(\d{1,2}))?$/.exec(item);
      if (!match || (!match[1] && !match[3] && match[4])) throw new Error("Invalid " + label.toLowerCase() + " syntax.");
      const start = match[1] ? min : Number(match[2]);
      const end = match[1] ? max : Number(match[3] ?? start);
      const step = Number(match[4] ?? 1);
      if (start < min || end > max || start > end || step < 1 || step > max - min + 1) throw new Error(label + " is outside its allowed range.");
      for (let value = start; value <= end; value += step) set.add(index === 4 && value === 7 ? 0 : value);
    }
    return [...set].sort((a, b) => a - b);
  });
  const [minutes, hours, monthDays, months, weekdays] = values;
  const occurrences: string[] = [];
  const day = new Date(reference);
  day.setUTCHours(0, 0, 0, 0);
  const limit = new Date(day);
  limit.setUTCFullYear(day.getUTCFullYear() + 8);
  const eitherDay = !parts[2].startsWith("*") && !parts[4].startsWith("*");
  for (; day < limit && occurrences.length < count; day.setUTCDate(day.getUTCDate() + 1)) {
    const monthDay = monthDays.includes(day.getUTCDate());
    const weekday = weekdays.includes(day.getUTCDay());
    if (!months.includes(day.getUTCMonth() + 1) || !(eitherDay ? monthDay || weekday : monthDay && weekday)) continue;
    for (const hour of hours) {
      for (const minute of minutes) {
        const timestamp = day.getTime() + (hour * 60 + minute) * 60_000;
        if (timestamp > reference.getTime() && occurrences.length < count) occurrences.push(new Date(timestamp).toISOString());
      }
    }
  }
  const explanation = fields.map(({ label }, index) => label + ": " + (parts[index] === "*" ? "every value" : values[index].join(", ")));
  return { explanation, occurrences, eitherDay };
}
