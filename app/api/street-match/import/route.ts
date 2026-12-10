import { z } from "zod";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { geocodeMany } from "@/lib/geo";
import { addressParts } from "@/lib/home-alerts";
import { nameKey, phoneKey } from "@/lib/duplicates";
import type { Contact, HomeAlert } from "@/lib/types";

/**
 * Street Match enrollments from another system (AgentLocator). Each entry is one watched home.
 * Matches an existing contact by phone, then by home address, then by name; otherwise creates one.
 * Protected by proxy.ts.
 */
const Entry = z.object({
  externalId: z.string().max(40).optional(),
  name: z.string().trim().min(1).max(160),
  phone: z.string().max(40).optional(),
  area: z.enum(["street", "radius", "building"]),
  address: z.string().trim().min(3).max(300),
  frequency: z.enum(["daily", "weekly"]).default("daily"),
  active: z.boolean(),
});
const Body = z.object({ source: z.string().max(40).default("AgentLocator"), entries: z.array(Entry).min(1).max(150) });

const addrKey = (a?: string) => {
  const p = addressParts(a);
  return p.number && p.street ? `${p.number}|${p.street}|${p.city}` : "";
};

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid batch" }, { status: 400 });
  const { source, entries } = parsed.data;
  const store = getStore();
  const contacts = await store.list("contacts");
  const byPhone = new Map(contacts.filter((c) => phoneKey(c.phone)).map((c) => [phoneKey(c.phone), c]));
  const byAddr = new Map(contacts.filter((c) => addrKey(c.address)).map((c) => [addrKey(c.address), c]));
  const byName = new Map(contacts.filter((c) => nameKey(c.name)).map((c) => [nameKey(c.name), c]));
  const byExt = new Map(contacts.flatMap((c) => (c.externalId ? [[c.externalId, c] as const] : [])));

  const geo = await geocodeMany(entries.map((e) => ({ address: e.address })));
  const now = nowIso();
  const touched = new Map<string, Contact>();
  let created = 0;
  let matched = 0;
  let skipped = 0;

  for (const [i, e] of entries.entries()) {
    const ext = e.externalId ? `${source.toLowerCase()}-${e.externalId}` : undefined;
    let c = (ext && (touched.get(byExt.get(ext)?.id ?? "") ?? byExt.get(ext))) || byPhone.get(phoneKey(e.phone)) || byAddr.get(addrKey(e.address)) || byName.get(nameKey(e.name));
    if (c) c = touched.get(c.id) ?? c;
    const alert: HomeAlert = {
      id: newId(),
      address: e.address.replace(/\s+,/g, ","),
      lat: geo[i]?.lat,
      lng: geo[i]?.lng,
      area: e.area,
      radiusKm: e.area === "radius" ? 1 : undefined,
      frequency: e.frequency,
      events: ["new", "sold", "price"],
      active: e.active,
      source,
      createdAt: now,
    };
    if (c) {
      if ((c.homeAlerts ?? []).some((a) => addrKey(a.address) === addrKey(alert.address))) {
        skipped++;
        continue;
      }
      matched++;
      const tags = [...new Set([...(c.tags ?? []), source, "Street Match"])];
      const fill: Partial<Contact> = c.address ? {} : { address: alert.address, addressType: "home", lat: alert.lat, lng: alert.lng, geoQuality: geo[i]?.quality };
      c = { ...c, ...fill, tags, homeAlerts: [...(c.homeAlerts ?? []), alert], phone: c.phone ?? (e.phone || undefined), externalId: c.externalId ?? ext };
      touched.set(c.id, c);
    } else {
      created++;
      const fresh: Contact = {
        id: newId(),
        name: e.name,
        phone: e.phone || undefined,
        address: alert.address,
        addressType: "home",
        lat: alert.lat,
        lng: alert.lng,
        geoQuality: geo[i]?.quality,
        stage: "Sphere",
        source,
        score: "unknown",
        qualification: {},
        tags: [source, "Street Match"],
        homeAlerts: [alert],
        externalId: ext,
        consentEmail: "none",
        consentSms: "none",
        createdAt: now,
      };
      await store.insert("contacts", fresh);
      touched.set(fresh.id, fresh);
      if (ext) byExt.set(ext, fresh);
      byAddr.set(addrKey(fresh.address), fresh);
      if (nameKey(fresh.name)) byName.set(nameKey(fresh.name), fresh);
    }
  }
  for (const c of touched.values()) {
    if (contacts.some((x) => x.id === c.id)) {
      await store.update("contacts", c.id, { tags: c.tags, homeAlerts: c.homeAlerts, address: c.address, addressType: c.addressType, lat: c.lat, lng: c.lng, geoQuality: c.geoQuality, phone: c.phone, externalId: c.externalId });
    } else {
      await store.update("contacts", c.id, { homeAlerts: c.homeAlerts });
    }
  }
  return Response.json({ created, matched, skipped });
}
