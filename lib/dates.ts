/** Dates in Toronto time, as YYYY-MM-DD strings. */
const TZ = "America/Toronto";

export function todayToronto(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(ymd: string, n: number) {
  const d = new Date(ymd + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function fmtDay(ymd?: string) {
  if (!ymd) return "";
  return new Date(ymd + "T12:00:00Z").toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function daysSince(iso?: string, now = new Date()) {
  if (!iso) return Infinity;
  return (now.getTime() - new Date(iso).getTime()) / 86_400_000;
}

export const money = (n?: number) => (n ? "$" + Math.round(n).toLocaleString("en-CA") : "");
export const short = (n: number) =>
  !n ? "$0" : n >= 1e6 ? "$" + (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + "M" : n >= 1e3 ? "$" + Math.round(n / 1e3) + "K" : "$" + Math.round(n);
