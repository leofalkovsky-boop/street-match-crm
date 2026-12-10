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
