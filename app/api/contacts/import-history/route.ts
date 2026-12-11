import { z } from "zod";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { geocodeMany } from "@/lib/geo";
import { nameKey } from "@/lib/duplicates";
import type { Activity, Contact } from "@/lib/types";
import { IMPORTED_KINDS, ACTIVITY_KINDS } from "@/lib/types";
import { cleanSource, stageFor } from "../import/route";

/**
 * AgentLocator history import (protected by proxy.ts). The browser reads the export file, converts each lead
 * with lib/import/agentlocator-history.ts and sends small batches here. Each lead is matched to the contact
 * already in the CRM (AgentLocator id, then email, phone, name); its timeline entries are added with their
 * original times and skipped if already imported, so running it twice changes nothing.
 * No messages are sent and nobody's consent changes.
 */
const KINDS = [...ACTIVITY_KINDS, ...IMPORTED_KINDS] as [string, ...string[]];
const Act = z.object({
  kind: z.enum(KINDS),
  note: z.string().max(4100),
  at: z.string().max(40),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  source: z.string().max(40).optional(),
  externalId: z.string().max(120),
  pinned: z.boolean().optional(),
  meta: z
    .object({
      direction: z.enum(["in", "out"]).optional(),
      status: z.string().max(40).optional(),
      subject: z.string().max(200).optional(),
      mls: z.string().max(20).optional(),
      url: z.string().max(300).optional(),
      views: z.number().optional(),
      bot: z.boolean().optional(),
    })
    .optional(),
});
const View = z.object({
  address: z.string().max(300),
  city: z.string().max(80).optional(),
  community: z.string().max(80).optional(),
  mls: z.string().max(20).optional(),
  price: z.number().optional(),
  views: z.number().optional(),
  photosViewed: z.number().optional(),
  lastViewed: z.string().max(40).optional(),
  beds: z.number().optional(),
  baths: z.number().optional(),
  type: z.string().max(40).optional(),
  saved: z.boolean().optional(),
  soldPrice: z.number().optional(),
  soldDate: z.string().max(40).optional(),
  image: z.string().max(300).optional(),
});
const Lead = z.object({
  contact: z.object({
    externalId: z.string().min(1).max(80),
    name: z.string().min(1).max(160),
    email: z.string().max(200).optional(),
    phone: z.string().max(40).optional(),
    address: z.string().max(300).optional(),
    city: z.string().max(80).optional(),
    postal: z.string().max(10).optional(),
    tags: z.array(z.string().max(40)).max(50),
    leadType: z.string().max(60).optional(),
    pipeline: z.string().max(60).optional(),
    source: z.string().max(300).optional(),
    registeredAt: z.string().max(40).optional(),
    lastActiveAt: z.string().max(40).optional(),
    lastContactAt: z.string().max(40).optional(),
    description: z.string().max(2000).optional(),
    extraFields: z.record(z.string().max(80), z.string().max(300)),
  }),
  activities: z.array(Act).max(5000),
  propertyViews: z.array(View).max(3000),
});
const Body = z.object({ leads: z.array(Lead).min(1).max(50) });

/** Two AgentLocator records for the same person: keep every home either viewed, with the higher counts. */
function mergeViews(a: NonNullable<Contact["propertyViews"]>, b: NonNullable<Contact["propertyViews"]>) {
  const key = (v: { mls?: string; address: string }) => v.mls || v.address.toLowerCase();
  const m = new Map(a.map((v) => [key(v), v]));
  for (const v of b) {
    const o = m.get(key(v));
    m.set(
      key(v),
      o
        ? { ...o, ...v, views: Math.max(o.views ?? 0, v.views ?? 0) || undefined, photosViewed: Math.max(o.photosViewed ?? 0, v.photosViewed ?? 0) || undefined, lastViewed: [o.lastViewed, v.lastViewed].filter(Boolean).sort().at(-1) }
        : v,
    );
  }
  return [...m.values()].sort((x, y) => (y.lastViewed ?? "").localeCompare(x.lastViewed ?? "")).slice(0, 3000);
}

const digits = (p?: string) => (p ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
const SIX_MONTHS = 183 * 24 * 3600 * 1000;
const later = (a?: string, b?: string) => (!a ? b : !b ? a : a > b ? a : b);

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid batch: " + parsed.error.issues[0]?.message }, { status: 400 });
  const store = getStore();
  try {
    const existing = await store.list("contacts", undefined, { full: true });
    const byExt = new Map<string, Contact>();
    const byKey = new Map<string, Contact>();
    const byName = new Map<string, Contact>();
    for (const c of existing) {
      if (c.externalId) byExt.set(c.externalId, c);
      if (c.email) byKey.set(c.email.toLowerCase(), c);
      if (digits(c.phone).length >= 10) byKey.set(digits(c.phone), c);
      if (nameKey(c.name) && !byName.has(nameKey(c.name))) byName.set(nameKey(c.name), c);
    }

    let matched = 0;
    let created = 0;
    let added = 0;
    let skipped = 0;
    let views = 0;
    const now = nowIso();

    for (const { contact: h, activities, propertyViews } of parsed.data.leads) {
      let c =
        byExt.get(h.externalId) ??
        (h.email ? byKey.get(h.email.toLowerCase()) : undefined) ??
        (digits(h.phone).length >= 10 ? byKey.get(digits(h.phone)) : undefined);
      if (!c) {
        const named = byName.get(nameKey(h.name));
        const clash =
          named &&
          ((h.email && named.email && h.email.toLowerCase() !== named.email.toLowerCase()) ||
            (digits(h.phone).length >= 10 && digits(named.phone).length >= 10 && digits(h.phone) !== digits(named.phone)));
        if (named && !clash) c = named;
      }

      const customFields = Object.fromEntries(Object.entries(h.extraFields).filter(([, v]) => v));
      if (c) {
        matched++;
        const patch: Partial<Contact> = {};
        if (!c.externalId && !byExt.has(h.externalId)) patch.externalId = h.externalId;
        if (!c.email && h.email) patch.email = h.email;
        if (!c.phone && h.phone) patch.phone = h.phone;
        if (!c.address && h.address) Object.assign(patch, { address: h.address, postal: h.postal });
        if (!c.city && h.city) patch.city = h.city;
        if (!c.leadType && h.leadType) patch.leadType = h.leadType;
        const tags = [...new Set([...(c.tags ?? []), "AgentLocator", ...h.tags])];
        if (tags.length !== (c.tags ?? []).length) patch.tags = tags;
        const cf = { ...customFields, ...(c.customFields ?? {}) };
        if (Object.keys(cf).length !== Object.keys(c.customFields ?? {}).length) patch.customFields = cf;
        if (propertyViews.length) patch.propertyViews = mergeViews(c.propertyViews ?? [], propertyViews);
        const active = later(c.lastActiveAt, h.lastActiveAt);
        if (active !== c.lastActiveAt) patch.lastActiveAt = active;
        const contacted = later(c.lastContactedAt, h.lastContactAt);
        if (contacted !== c.lastContactedAt) patch.lastContactedAt = contacted;
        if (h.registeredAt && h.registeredAt < c.createdAt) patch.createdAt = h.registeredAt;
        if (!c.notes && h.description) patch.notes = h.description;
        if (Object.keys(patch).length) c = await store.update("contacts", c.id, patch);
      } else {
        created++;
        const reg = h.registeredAt ? new Date(h.registeredAt) : undefined;
        const recent = reg && Date.now() - reg.getTime() < SIX_MONTHS;
        const [g] = h.address ? await geocodeMany([{ address: [h.address, h.city].filter(Boolean).join(", "), postal: h.postal }]) : [undefined];
        c = await store.insert("contacts", {
          id: newId(),
          name: h.name,
          email: h.email,
          phone: h.phone,
          address: h.address ? [h.address, h.city].filter(Boolean).join(", ") : undefined,
          postal: h.postal,
          lat: g?.lat,
          lng: g?.lng,
          geoQuality: g?.quality,
          city: h.city,
          stage: stageFor(h.pipeline, h.leadType, "New lead"),
          source: cleanSource(h.source) ?? "AgentLocator",
          sourcePage: h.source && /^https?:/i.test(h.source) ? h.source : undefined,
          score: "unknown",
          qualification: {},
          leadType: h.leadType,
          externalId: h.externalId,
          tags: [...new Set(["AgentLocator", ...h.tags])],
          customFields: Object.keys(customFields).length ? customFields : undefined,
          notes: h.description,
          propertyViews: propertyViews.length ? propertyViews : undefined,
          lastActiveAt: h.lastActiveAt,
          lastContactedAt: h.lastContactAt,
          // CASL: an inquiry in the last 6 months is implied consent to email about it; texts need express consent.
          consentEmail: recent ? "implied" : "none",
          consentSms: "none",
          consentSource: recent ? "Inquiry on AgentLocator website (imported)" : undefined,
          consentDate: recent ? h.registeredAt : undefined,
          createdAt: h.registeredAt ?? now,
        });
        byExt.set(h.externalId, c);
        if (h.email) byKey.set(h.email.toLowerCase(), c);
        if (digits(h.phone).length >= 10) byKey.set(digits(h.phone), c);
      }
      views += propertyViews.length;

      // Timeline: add only entries not imported before. One AgentLocator email can go to several leads,
      // so a copy on a second contact gets that lead's id appended to stay unique.
      const have = new Set((await store.list("activities", { contactId: c.id })).map((a) => a.externalId).filter(Boolean));
      const alt = (ext: string) => `${ext}:${h.externalId}`.slice(0, 160);
      const rows: Activity[] = [];
      for (const a of activities) {
        if (have.has(a.externalId) || have.has(alt(a.externalId))) {
          skipped++;
          continue;
        }
        have.add(a.externalId);
        rows.push({ ...(a as Omit<Activity, "id" | "contactId" | "createdAt">), id: newId(), contactId: c.id, createdAt: now });
      }
      const isDup = (e: unknown) => /duplicate key|unique constraint/i.test(e instanceof Error ? e.message : String(e));
      let inserted = 0;
      for (let i = 0; i < rows.length; i += 500) {
        const chunk = rows.slice(i, i + 500);
        try {
          await store.insertMany("activities", chunk);
          inserted += chunk.length;
        } catch (e) {
          if (!isDup(e)) throw e;
          for (const r of chunk) {
            try {
              await store.insert("activities", r);
              inserted++;
            } catch (e1) {
              if (!isDup(e1)) throw e1;
              try {
                await store.insert("activities", { ...r, id: newId(), externalId: alt(r.externalId!) });
                inserted++;
              } catch (e2) {
                if (!isDup(e2)) throw e2;
                skipped++;
              }
            }
          }
        }
      }
      added += inserted;
    }
    return Response.json({ matched, created, added, skipped, views });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[import-history]", err);
    if (/column|schema cache|does not exist/i.test(msg)) {
      return Response.json({ error: "needs-migration", detail: msg }, { status: 409 });
    }
    return Response.json({ error: "Import failed: " + msg.slice(0, 200) }, { status: 500 });
  }
}
