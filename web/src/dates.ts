// Days are "YYYY-MM-DD" strings. The server decides which day is today.
const at = (day: string) => new Date(`${day}T12:00:00`);
export const format = (day: string, o: Intl.DateTimeFormatOptions) => at(day).toLocaleDateString("en-GB", o);
export const longDay = (day: string) => format(day, { weekday: "long", day: "numeric", month: "long" });
export function relativeDay(day: string, today: string) {
  const away = Math.round((+at(day) - +at(today)) / 86_400_000);
  if (away === 0) return "Today";
  if (away === 1) return "Tomorrow";
  if (away === -1) return "Yesterday";
  return format(day, { weekday: "short", day: "numeric", month: "short" });
}
