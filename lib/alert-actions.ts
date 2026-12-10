"use server";

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { geocode } from "@/lib/geo";
import { defaultAlertFor } from "@/lib/home-alerts";
import { selectedContacts } from "@/lib/bulk-actions";
import { ALERT_EVENTS, type AlertEvent, type HomeAlert } from "@/lib/types";

const str = (f: FormData, k: string, max = 300) => String(f.get(k) ?? "").trim().slice(0, max);
const refresh = () => revalidatePath("/", "layout");

/** Add or edit one alert on a contact. */
export async function saveAlert(form: FormData) {
  const store = getStore();
  const c = await store.get("contacts", str(form, "contactId", 80));
  if (!c) return;
  const id = str(form, "alertId", 80);
  const address = str(form, "address") || c.address || "";
  if (!address) return;
  const old = c.homeAlerts?.find((a) => a.id === id);
  const area = (["street", "radius", "building"] as const).find((a) => a === str(form, "area")) ?? "street";
  const events = form.getAll("events").map(String).filter((e): e is AlertEvent => (ALERT_EVENTS as readonly string[]).includes(e));
  const radiusKm = Math.min(25, Math.max(0.2, Number(str(form, "radiusKm", 6)) || 1));
  let where: Pick<HomeAlert, "lat" | "lng"> = old && old.address === address ? { lat: old.lat, lng: old.lng } : address === c.address ? { lat: c.lat, lng: c.lng } : {};
  if (where.lat == null) {
    const g = await geocode(address);
    if (g) where = { lat: g.lat, lng: g.lng };
  }
  const next: HomeAlert = {
    id: old?.id ?? newId(),
    address,
    ...where,
    area,
    radiusKm: area === "radius" ? radiusKm : undefined,
    frequency: str(form, "frequency") === "weekly" ? "weekly" : "daily",
    events: events.length ? events : ["new", "sold", "price"],
    active: old ? old.active : true,
    source: old?.source,
    lastSentAt: old?.lastSentAt,
    createdAt: old?.createdAt ?? nowIso(),
  };
  const list = old ? (c.homeAlerts ?? []).map((a) => (a.id === old.id ? next : a)) : [...(c.homeAlerts ?? []), next];
  await store.update("contacts", c.id, { homeAlerts: list });
  refresh();
}

export async function toggleAlert(form: FormData) {
  const store = getStore();
  const c = await store.get("contacts", str(form, "contactId", 80));
  if (!c) return;
  const id = str(form, "alertId", 80);
  await store.update("contacts", c.id, { homeAlerts: (c.homeAlerts ?? []).map((a) => (a.id === id ? { ...a, active: !a.active } : a)) });
  refresh();
}

export async function removeAlert(form: FormData) {
  const store = getStore();
  const c = await store.get("contacts", str(form, "contactId", 80));
  if (!c) return;
  const list = (c.homeAlerts ?? []).filter((a) => a.id !== str(form, "alertId", 80));
  await store.update("contacts", c.id, { homeAlerts: list.length ? list : undefined });
  refresh();
}

/** Enrolls contacts with a home address and no alert yet: everyone, or the ones ticked on the Contacts page. */
export async function enrollWithAddress(_prev: string | null, form: FormData): Promise<string> {
  const store = getStore();
  const people = form.get("scope") ? await selectedContacts(form) : await store.list("contacts");
  const now = nowIso();
  let n = 0;
  for (const c of people) {
    if (c.homeAlerts?.length || !c.address || c.addressType === "work" || c.unsubscribedAt) continue;
    const a = defaultAlertFor(c, now);
    if (!a) continue;
    await store.update("contacts", c.id, { homeAlerts: [a] });
    n++;
  }
  refresh();
  return n ? `Enrolled ${n.toLocaleString()} contact${n === 1 ? "" : "s"}: same street, daily, new listings, solds and price changes.` : "Everyone with an address is already enrolled.";
}

/** A call task for each person whose alerts are waiting for consent: Leo confirms by phone and records it. */
export async function confirmCallTasks(form: FormData) {
  const store = getStore();
  const ids = [...new Set(form.getAll("contactId").map(String))].slice(0, 200);
  const open = new Set((await store.list("tasks")).filter((t) => !t.done && t.title.startsWith("Confirm Street Match alerts")).map((t) => t.contactId));
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
  for (const id of ids) {
    if (open.has(id)) continue;
    const c = await store.get("contacts", id);
    if (!c) continue;
    await store.insert("tasks", {
      id: newId(),
      contactId: id,
      title: `Confirm Street Match alerts with ${c.name.split(/[\s&]/)[0] || "them"}`,
      kind: "Call",
      due: today,
      notes: "Ask if they'd like to keep getting alerts about homes listed, sold or reduced near them. If yes, record email consent on their contact page.",
      done: false,
      createdAt: nowIso(),
    });
  }
  refresh();
}

/** Places homes and contacts without a map location, in batches (Geocodio's free plan covers 2,500 a day). */
export async function placeOnMap(_prev: string | null): Promise<string> {
  const store = getStore();
  const { geocodeMany, lastGeocodeError } = await import("@/lib/geo");
  if (!process.env.GEOCODIO_API_KEY) return "The Geocodio key isn't set in Vercel, so addresses can't be looked up yet.";
  const contacts = await store.list("contacts");
  type Job = { contactId: string; alertId?: string; address: string; postal?: string };
  const jobs: Job[] = [];
  for (const c of contacts) {
    if (c.address && c.addressType !== "work" && (c.lat == null || c.geoQuality === "approximate")) jobs.push({ contactId: c.id, address: c.address, postal: c.postal });
    for (const a of c.homeAlerts ?? []) if (a.lat == null && a.address) jobs.push({ contactId: c.id, alertId: a.id, address: a.address, postal: a.postal });
  }
  if (!jobs.length) return "Every home is already on the map.";
  const batch = jobs.slice(0, 1000);
  const geo = await geocodeMany(batch.map((j) => ({ address: j.address, postal: j.postal })));
  const err = (await import("@/lib/geo")).lastGeocodeError ?? lastGeocodeError;
  const byContact = new Map(contacts.map((c) => [c.id, c]));
  let placed = 0;
  const patches = new Map<string, Partial<import("@/lib/types").Contact>>();
  batch.forEach((j, i) => {
    const g = geo[i];
    if (!g) return;
    const c = byContact.get(j.contactId)!;
    const p = patches.get(c.id) ?? {};
    if (j.alertId) {
      const list = p.homeAlerts ?? c.homeAlerts ?? [];
      p.homeAlerts = list.map((a) => (a.id === j.alertId ? { ...a, lat: g.lat, lng: g.lng } : a));
      if (c.lat == null && c.address && c.address === j.address) Object.assign(p, { lat: g.lat, lng: g.lng, geoQuality: g.quality });
    } else if (g.quality === "exact" || c.lat == null) {
      Object.assign(p, { lat: g.lat, lng: g.lng, geoQuality: g.quality });
    }
    patches.set(c.id, p);
    placed++;
  });
  for (const [id, p] of patches) await store.update("contacts", id, p);
  refresh();
  const left = jobs.length - batch.length;
  if (err && !placed) return `Address lookup failed. ${err}`;
  return `Placed ${placed.toLocaleString()} of ${batch.length.toLocaleString()} addresses on the map${left ? `; ${left.toLocaleString()} left, click again` : ""}.${err ? ` Note: ${err}` : ""}`;
}
