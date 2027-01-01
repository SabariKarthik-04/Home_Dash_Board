// Calendar days are plain "YYYY-MM-DD" strings in the server's time zone.
const pad = (n: number) => String(n).padStart(2, "0");
const parts = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (day: string) => new Date(`${day}T12:00:00`);

export const today = () => parts(new Date());
export function isDay(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(+at(v)) && parts(at(v)) === v;
}
export function addDays(day: string, n: number) {
  const d = at(day);
  d.setDate(d.getDate() + n);
  return parts(d);
}
/** 0 = Monday */
export const weekday = (day: string) => (at(day).getDay() + 6) % 7;
export const weekOf = (day: string) =>
  Array.from({ length: 7 }, (_, i) => addDays(day, i - weekday(day)));
export const format = (day: string, o: Intl.DateTimeFormatOptions) =>
  at(day).toLocaleDateString("en-GB", o);
export const longDay = (day: string) =>
  format(day, { weekday: "long", day: "numeric", month: "long" });
export function relativeDay(day: string) {
  const t = today();
  if (day === t) return "Today";
  if (day === addDays(t, 1)) return "Tomorrow";
  if (day === addDays(t, -1)) return "Yesterday";
  return format(day, { weekday: "short", day: "numeric", month: "short" });
}
