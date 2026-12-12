import { milesBetween } from "@/lib/geo";
import type { AlertEvent, Contact, HomeAlert, Listing } from "@/lib/types";

const KM_PER_MI = 1.609344;
export const DEFAULT_ALERT_RADIUS_KM = 1;

/** "24 Buckthorn Road, Thornhill" → { number: "24", street: "buckthorn", city: "thornhill" } */
export function addressParts(address?: string) {
  const [line = "", ...rest] = (address ?? "").split(",").map((x) => x.trim().toLowerCase());
  const unitless = line.replace(/^(unit|suite|apt)\s*\S+\s*/i, "").replace(/^\d+[a-z]?\s*-\s*/i, "");
  const m = unitless.match(/^(\d+[a-z]?)\s+(.+)$/);
  const streetRaw = (m ? m[2] : unitless)
    .replace(/\b(street|st|road|rd|avenue|ave|av|ve|drive|dr|crescent|cres|cr|court|crt|ct|circle|circ|cir|boulevard|blvd|place|pl|lane|ln|way|gate|terrace|terr|trail|tr|square|sq|park|parkway|pkwy|east|west|north|south|e|w|n|s)\b\.?/g, "")
    .replace(/[^a-z0-9]/g, "");
  const city = (rest[0] ?? "").replace(/[^a-z]/g, "");
  return { number: m?.[1] ?? "", street: streetRaw, city };
}

/** Does this listing fall inside the alert's area? Never alerts someone about their own home. */
export function inArea(alert: HomeAlert, listing: Listing): boolean {
  const a = addressParts(alert.address);
  const l = addressParts(listing.address + (listing.city ? `, ${listing.city}` : ""));
  const sameStreet = !!a.street && a.street === l.street && (!a.city || !l.city || a.city === l.city);
  if (sameStreet && a.number && a.number === l.number && alert.area !== "building") return false; // their own home
  if (alert.area === "street") return sameStreet;
  if (alert.area === "building") return sameStreet && !!a.number && a.number === l.number;
  if (alert.lat == null || alert.lng == null || listing.lat == null || listing.lng == null) return sameStreet;
  const km = milesBetween({ lat: alert.lat, lng: alert.lng }, { lat: listing.lat, lng: listing.lng }) * KM_PER_MI;
  return km <= (alert.radiusKm ?? DEFAULT_ALERT_RADIUS_KM);
}

export interface AlertItem {
  event: AlertEvent;
  listing: Listing;
  at: string;
}

/** Listing events since `since` (new, sold, price change) that this alert wants to hear about. */
export function eventsFor(alert: HomeAlert, listings: Listing[], since: string): AlertItem[] {
  const out: AlertItem[] = [];
  for (const l of listings) {
    if (!inArea(alert, l)) continue;
    if (alert.events.includes("new") && l.listedAt > since && l.status === "active") out.push({ event: "new", listing: l, at: l.listedAt });
    if (alert.events.includes("sold") && l.soldAt && l.soldAt > since) out.push({ event: "sold", listing: l, at: l.soldAt });
    if (alert.events.includes("price") && l.priceChangedAt && l.priceChangedAt > since && l.previousPrice) out.push({ event: "price", listing: l, at: l.priceChangedAt });
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** Is this alert due? Daily: once a day. Weekly: every 7 days. */
export function isDue(alert: HomeAlert, now = new Date()) {
  if (!alert.active) return false;
  if (!alert.lastSentAt) return true;
  const hours = (now.getTime() - new Date(alert.lastSentAt).getTime()) / 3_600_000;
  return hours >= (alert.frequency === "weekly" ? 7 * 24 : 20);
}

/** The text of one alert email (the designed-email footer with CASL details is added when sent). */
export function alertEmailText(c: Pick<Contact, "name">, alert: HomeAlert, items: AlertItem[], agent: string, evaluationLink?: string) {
  const first = c.name.split(/\s|&/)[0] || "there";
  const where = alert.area === "street" ? `on your street` : alert.area === "building" ? `in your building` : `within ${alert.radiusKm ?? DEFAULT_ALERT_RADIUS_KM} km of your home`;
  const money = (n?: number) => (n ? `$${n.toLocaleString("en-CA")}` : "price on request");
  const lines = items.slice(0, 12).map(({ event, listing: l }) =>
    event === "new"
      ? `New listing: ${l.address} at ${money(l.price)}${l.beds ? `, ${l.beds} bed` : ""}`
      : event === "sold"
        ? `Sold: ${l.address}${l.soldPrice ? ` for ${money(l.soldPrice)}` : ""}`
        : `Price change: ${l.address}, now ${money(l.price)} (was ${money(l.previousPrice)})`,
  );
  return {
    subject: `${items.length} update${items.length === 1 ? "" : "s"} ${where}`,
    body: `Hi ${first},\n\nHere's what changed ${where} (${alert.address}):\n\n${lines.join("\n")}\n\n${evaluationCta(evaluationLink)}\n\n${agent}`,
  };
}

/** A new alert for a contact's own address. */
export function defaultAlertFor(c: Pick<Contact, "address" | "postal" | "lat" | "lng">, now: string, source?: string): HomeAlert | null {
  if (!c.address) return null;
  return {
    id: (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random()}`).toString(),
    address: c.address,
    postal: c.postal,
    lat: c.lat,
    lng: c.lng,
    area: "street",
    frequency: "daily",
    events: ["new", "sold", "price"],
    active: true,
    source,
    createdAt: now,
  };
}

/** The closing ask in alerts and value updates: one click for a free evaluation, or just reply. */
export function evaluationCta(link?: string) {
  return link
    ? `Curious what this means for your home? Get your free home evaluation (takes 10 seconds):\n${link}\n\nOr just reply to this email.`
    : "Curious what this means for your home's value? Just reply.";
}
