export function timeOf(t: number, clock24: boolean, seconds = false): string {
  const d = new Date(t);
  const h = d.getHours(), m = String(d.getMinutes()).padStart(2, "0") + (seconds ? `:${String(d.getSeconds()).padStart(2, "0")}` : "");
  if (clock24) return `${String(h).padStart(2, "0")}:${m}`;
  return `${((h + 11) % 12) + 1}:${m} ${h < 12 ? "AM" : "PM"}`;
}

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function dayLabel(t: number): string {
  const d = new Date(t), now = new Date();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameDay(d, now)) return "Today";
  if (sameDay(d, yesterday)) return "Yesterday";
  if (now.getTime() - t < 6 * 86400_000) return DAYS[d.getDay()];
  return `${MONTHS[d.getMonth()]} ${d.getDate()}${d.getFullYear() !== now.getFullYear() ? `, ${d.getFullYear()}` : ""}`;
}

/** Short stamp for list rows: time today, weekday this week, date otherwise. */
export function shortStamp(t: number | undefined, clock24: boolean): string {
  if (!t) return "";
  const d = new Date(t), now = new Date();
  if (sameDay(d, now)) return timeOf(t, clock24);
  if (now.getTime() - t < 6 * 86400_000) return DAYS[d.getDay()].slice(0, 3);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export const isSameDay = (a: number, b: number) => sameDay(new Date(a), new Date(b));

export function initials(name: string): string {
  const parts = name.trim().split(/[\s._-]+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[1][0]).toUpperCase();
}

/** Stable color from a string, for letter avatars. */
export function hueColor(seed: string, dark: boolean): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 360;
  return `hsl(${h}, ${dark ? 45 : 55}%, ${dark ? 38 : 62}%)`;
}
