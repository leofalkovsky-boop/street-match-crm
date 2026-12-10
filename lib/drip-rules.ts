import type { LeadKind } from "./types";

/** Which drip audience a lead type belongs to ("Home Buyer" → buyer, "Rental" → renter…). */
export function leadKind(leadType?: string, stage?: string): LeadKind | undefined {
  const t = `${leadType ?? ""}`.toLowerCase();
  if (/landlord|investor|rental owner|income property/.test(t)) return "landlord";
  if (/rent|tenant|lease/.test(t)) return "renter";
  if (/sell|seller|home ?worth|valuation|listing/.test(t)) return "seller";
  if (/buy|purchas|first[- ]time/.test(t)) return "buyer";
  if (stage === "Active seller") return "seller";
  if (stage === "Active buyer") return "buyer";
  return undefined;
}

/** Day of the week (0 Sunday … 6 Saturday) in Toronto. */
export function torontoWeekday(now: Date) {
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", weekday: "short" }).format(now);
  return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(day);
}

export function torontoHour(now: Date) {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Toronto", hour: "numeric", hourCycle: "h23" }).format(now));
}

/** Automatic drip messages go out on weekdays from 10 am to 7 pm Toronto time. */
export function canAutoSendNow(now: Date) {
  const d = torontoWeekday(now);
  const h = torontoHour(now);
  return d >= 1 && d <= 5 && h >= 10 && h < 19;
}

/** CASL: every automatic text names Leo and the brokerage and says how to opt out. */
export function smsWithId(body: string, agent: string, brokerage: string) {
  const tag = ` – ${agent}, ${brokerage.replace(/,?\s*Brokerage$/i, "")}. Reply STOP to opt out.`;
  return body.includes("STOP") ? body : body.trimEnd() + tag;
}
