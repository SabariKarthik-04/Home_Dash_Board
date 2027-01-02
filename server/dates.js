// Calendar days are plain "YYYY-MM-DD" strings in the server's time zone.
const pad = (n) => String(n).padStart(2, "0");
const text = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const at = (day) => new Date(`${day}T12:00:00`);

export const today = () => text(new Date());
export const isDay = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(+at(v)) && text(at(v)) === v;
export function addDays(day, n) {
  const d = at(day);
  d.setDate(d.getDate() + n);
  return text(d);
}
/** The same day of the month, or the last day when that month is shorter. */
export function addMonths(day, n, dayOfMonth = Number(day.slice(8))) {
  const [y, m] = day.split("-").map(Number);
  const last = new Date(y, m + n, 0).getDate();
  return text(new Date(y, m - 1 + n, Math.min(dayOfMonth, last), 12));
}
/** 0 = Monday */
export const weekday = (day) => (at(day).getDay() + 6) % 7;
export const weekOf = (day) => Array.from({ length: 7 }, (_, i) => addDays(day, i - weekday(day)));
