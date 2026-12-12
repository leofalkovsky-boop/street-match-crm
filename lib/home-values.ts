import { addDays, daysSince, todayToronto } from "@/lib/dates";
import { milesBetween } from "@/lib/geo";
import type { Contact, Listing } from "@/lib/types";

export const history = (c: Contact) => [...(c.valueHistory ?? [])].sort((a, b) => a.date.localeCompare(b.date));
export const currentValue = (c: Contact) => history(c).at(-1)?.value ?? 0;
export const equity = (c: Contact) => (currentValue(c) ? currentValue(c) - (c.mortgageBalance ?? 0) : 0);
export const pctChange = (now?: number, then?: number) => (now && then ? ((now - then) / then) * 100 : null);
export const fmtPct = (p: number | null) => (p == null ? "" : `${p >= 0 ? "+" : ""}${p.toFixed(1)}%`);

export function yearsOwned(c: Contact, now = new Date()) {
  return c.purchaseDate ? (now.getTime() - new Date(c.purchaseDate + "T12:00:00Z").getTime()) / (365.25 * 86_400_000) : 0;
}

/** Active listings within the radius of a contact's home, nearest first. */
export function listingsNear(c: Contact, listings: Listing[], radiusMi: number) {
  if (c.lat == null || c.lng == null || c.addressType === "work") return [];
  const norm = (s?: string) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  return listings
    .filter((l) => l.status === "active" && l.lat != null && l.lng != null && norm(l.address) !== norm(c.address))
    .map((l) => ({ listing: l, distanceMi: milesBetween({ lat: c.lat!, lng: c.lng! }, { lat: l.lat!, lng: l.lng! }) }))
    .filter((x) => x.distanceMi <= radiusMi)
    .sort((a, b) => a.distanceMi - b.distanceMi);
}

/** Reasons to reach out to a homeowner now. */
export function signals(c: Contact, listings: Listing[], radiusMi: number, now = new Date()): string[] {
  const out: string[] = [];
  const today = todayToronto(now);
  const near = listingsNear(c, listings, radiusMi).filter((x) => daysSince(x.listing.listedAt, now) <= 30);
  if (near.length) out.push(`${near.length} new listing${near.length > 1 ? "s" : ""} nearby`);
  if (c.mortgageRenewal && c.mortgageRenewal >= today && c.mortgageRenewal <= addDays(today, 180)) out.push("Mortgage renews within 6 months");
  else if (c.mortgageRenewal && c.mortgageRenewal < today && c.mortgageRenewal >= addDays(today, -30)) out.push("Mortgage renewal just passed");
  const g = pctChange(currentValue(c), c.purchasePrice);
  if (g != null && g >= 20) out.push(`Value up ${Math.round(g)}% since purchase`);
  const y = yearsOwned(c, now);
  if (y >= 5) out.push(`Owned ${Math.floor(y)}+ years`);
  if (currentValue(c) && daysSince(c.lastValueUpdateSent, now) > 90) out.push("Value update due");
  if (!currentValue(c) && c.address && ["Past client", "Sphere"].includes(c.stage)) out.push("Needs a value");
  return out;
}

export function updateEmail(c: Contact, listings: Listing[], radiusMi: number, agent: string, brokerage: string, evaluationLink?: string) {
  const h = history(c);
  const v = currentValue(c);
  const prev = h.length > 1 ? h.at(-2)!.value : undefined;
  const money = (n: number) => "$" + Math.round(n).toLocaleString("en-CA");
  const near = listingsNear(c, listings, radiusMi).slice(0, 3);
  const first = c.name.split(" ")[0] || "there";
  const lines = [
    `Hi ${first},`,
    "",
    `Here's your home value update for ${c.address}.`,
    "",
    `Estimated value: ${money(v)}${prev ? ` (${fmtPct(pctChange(v, prev))} since my last update)` : ""}`,
    c.purchasePrice ? `Change since you bought: ${fmtPct(pctChange(v, c.purchasePrice))}` : "",
    c.mortgageBalance ? `Estimated equity: ${money(equity(c))}` : "",
    near.length ? `\nListed near you right now: ${near.map((x) => `${x.listing.address} at ${money(x.listing.price ?? 0)} (${x.distanceMi.toFixed(1)} mi)`).join("; ")}.` : "",
    "",
    "This is my estimate from recent sales nearby, not an appraisal. Happy to walk you through what's driving it any time.",
    evaluationLink ? `\nWant a detailed evaluation of your home? It takes 10 seconds:\n${evaluationLink}` : "",
    "",
    agent,
    brokerage,
  ];
  return lines.filter((l, i) => l !== "" || lines[i - 1] !== "").join("\n").replace(/\n{3,}/g, "\n\n");
}
