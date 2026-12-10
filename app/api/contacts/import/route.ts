import { z } from "zod";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { geocodeMany } from "@/lib/geo";
import type { Activity, Contact, ContactStage } from "@/lib/types";
import { nameKey } from "@/lib/duplicates";

/**
 * Bulk contact import (protected by proxy.ts). The browser parses the .vcf/.csv and sends
 * batches of up to 500 contacts, so a large export with photos never has to be uploaded.
 * Imported contacts get NO automatic messages: consent is "none" until Leo or the contact opts in.
 */
const Row = z.object({
  name: z.string().trim().min(1).max(160),
  email: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(60).optional(),
  address: z.string().trim().max(300).optional(),
  postal: z.string().trim().max(10).optional(),
  addressType: z.enum(["home", "other", "work"]).optional(),
  company: z.string().trim().max(160).optional(),
  birthday: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().max(2000).optional(),
  source: z.string().trim().max(60).optional(),
  leadType: z.string().trim().max(60).optional(),
  pipeline: z.string().trim().max(60).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
  registeredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}/).optional(),
  city: z.string().trim().max(80).optional(),
  history: z.string().max(20000).optional(),
  profileUrl: z.string().max(300).optional(),
  title: z.string().max(120).optional(),
  externalId: z.string().max(80).optional(),
  extraFields: z.record(z.string().max(60), z.string().max(300)).optional(),
});
const Body = z.object({ source: z.string().trim().min(1).max(40).default("Phone contacts"), contacts: z.array(Row).min(1).max(500) });

/** AgentLocator pipeline / lead type → this CRM's stage. */
export function stageFor(pipeline = "", leadType = "", fallback: ContactStage = "Sphere"): ContactStage {
  const p = pipeline.toLowerCase();
  const t = leadType.toLowerCase();
  if (/closed|past client|sold|won/.test(p)) return "Past client";
  if (/sphere|friend|family|referral partner|archived|^client$/.test(p) || /sphere|friend|family/.test(t)) return "Sphere";
  if (/active|showing|offer|appointment|hot|prospect|contract/.test(p)) return /sell|list/.test(t) ? "Active seller" : "Active buyer";
  if (p || t) return "New lead";
  return fallback;
}

/** A website URL as the source becomes a readable name: "https://search.leofalkovsky.com/" → "search.leofalkovsky.com". */
export function cleanSource(src?: string) {
  if (!src) return undefined;
  const m = src.match(/^https?:\/\/(?:www\.)?([^/?#]+)/i);
  return (m ? m[1] : src).slice(0, 60);
}

/** "AgentLocator", "BoldTrail", "Phone contacts", "CSV import" → the tag put on every contact from that place. */
export function platformTagFor(source: string) {
  return source.trim().slice(0, 40) || "Imported";
}

function customFieldsFor(c: { pipeline?: string; profileUrl?: string; title?: string; extraFields?: Record<string, string> }, source: string) {
  const f: Record<string, string> = { ...(c.extraFields ?? {}) };
  if (c.pipeline) f[`${source} status`] = c.pipeline;
  if (c.profileUrl) f[/linkedin\.com/i.test(c.profileUrl) ? "LinkedIn" : "Profile"] = c.profileUrl;
  if (c.title) f["Job title"] = c.title;
  return Object.keys(f).length ? f : undefined;
}

/** A date-only value means that day in Toronto, so read it as noon UTC rather than midnight (the evening before). */
function registeredDate(v?: string) {
  if (!v) return undefined;
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00Z` : v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

const SIX_MONTHS = 183 * 24 * 3600 * 1000;

const digits = (p?: string) => (p ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid import batch" }, { status: 400 });
  const store = getStore();
  const existing = await store.list("contacts");
  const takenExternal = new Set(existing.map((c) => c.externalId).filter(Boolean));
  // Every import is tagged with where it came from, so Leo can segment by platform.
  const platformTag = platformTagFor(parsed.data.source);
  const have = new Map<string, Contact | null>();
  for (const c of existing) {
    if (c.email) have.set(c.email.toLowerCase(), c);
    if (digits(c.phone).length >= 10) have.set(digits(c.phone), c);
  }

  const byName = new Map<string, Contact>();
  for (const c of existing) if (nameKey(c.name) && !byName.has(nameKey(c.name))) byName.set(nameKey(c.name), c);
  const patches = new Map<string, Partial<Contact>>();
  // A merged contact keeps the earliest sign-up date we know of (e.g. AgentLocator's registration).
  const keepEarliest = (target: Contact, registeredAt?: string) => {
    const d = registeredDate(registeredAt);
    if (!d) return;
    const p = patches.get(target.id) ?? {};
    const current = p.createdAt ?? target.createdAt;
    // An earlier import may have stored the day only (midnight UTC); a precise time that day replaces it.
    const cur = new Date(current);
    const dayOnly = (cur.getUTCHours() === 0 || cur.getUTCHours() === 12) && cur.getUTCMinutes() === 0 && cur.getUTCSeconds() === 0 && Math.abs(d.getTime() - new Date(current).getTime()) < 36 * 3600 * 1000;
    if (d.toISOString() < current || dayOnly) {
      p.createdAt = d.toISOString();
      patches.set(target.id, p);
    }
  };

  // Someone already in the CRM is kept as one contact; they just gain this platform's tag.
  const alsoTagged = new Map<string, Contact>();
  const fresh = parsed.data.contacts.filter((c) => {
    // Re-importing the same export skips people already brought in from that system.
    if (c.externalId && takenExternal.has(c.externalId)) return false;
    if (c.externalId) takenExternal.add(c.externalId);
    const keys = [c.email?.toLowerCase(), digits(c.phone).length >= 10 ? digits(c.phone) : undefined].filter(Boolean) as string[];
    const match = keys.map((k) => have.get(k)).find((v) => v !== undefined);
    if (match !== undefined) {
      if (match && !(match.tags ?? []).includes(platformTag)) alsoTagged.set(match.id, match);
      if (match) keepEarliest(match, c.registeredAt);
      return false;
    }
    // Same name, and no conflicting email or phone: the same person, so fill in what's missing.
    const named = byName.get(nameKey(c.name));
    if (named) {
      const clash = (c.email && named.email && c.email.toLowerCase() !== named.email.toLowerCase()) || (digits(c.phone).length >= 10 && digits(named.phone).length >= 10 && digits(c.phone) !== digits(named.phone));
      if (!clash) {
        const p = patches.get(named.id) ?? {};
        if (c.email && !named.email && !p.email) p.email = c.email.toLowerCase();
        if (c.phone && !named.phone && !p.phone) p.phone = c.phone;
        if (c.address && !named.address && !p.address) Object.assign(p, { address: c.address, postal: c.postal, addressType: c.addressType });
        patches.set(named.id, p);
        keepEarliest(named, c.registeredAt);
        if (!(named.tags ?? []).includes(platformTag)) alsoTagged.set(named.id, named);
        keys.forEach((k) => have.set(k, named));
        return false;
      }
    }
    keys.forEach((k) => have.set(k, null));
    return true;
  });
  for (const id of new Set([...alsoTagged.keys(), ...patches.keys()])) {
    const c = alsoTagged.get(id) ?? existing.find((x) => x.id === id)!;
    const patch: Partial<Contact> = { ...(patches.get(id) ?? {}) };
    if (alsoTagged.has(id)) patch.tags = [...(c.tags ?? []), platformTag];
    if (patch.address) {
      const [g] = await geocodeMany([{ address: patch.address, postal: patch.postal }]);
      if (g) Object.assign(patch, { lat: g.lat, lng: g.lng, geoQuality: g.quality });
    }
    if (Object.keys(patch).length) await store.update("contacts", id, patch);
  }

  // Only home (or untyped) addresses say where someone lives; work addresses aren't mapped.
  const toLocate = fresh.map((c) => (c.addressType !== "work" ? { address: c.address, postal: c.postal } : {}));
  const geo = await geocodeMany(toLocate);

  const now = nowIso();
  const crm = ["AgentLocator", "BoldTrail"].includes(parsed.data.source);
  const rows: Contact[] = fresh.map((c, i) => {
    const registered = registeredDate(c.registeredAt);
    // CASL: someone who asked about homes gives implied consent for 6 months after the inquiry.
    const recentInquiry = crm && registered && !Number.isNaN(registered.getTime()) && Date.now() - registered.getTime() < SIX_MONTHS;
    return {
    id: newId(),
    name: c.name,
    email: c.email || undefined,
    phone: c.phone || undefined,
    address: c.address,
    postal: c.postal,
    addressType: c.addressType,
    lat: geo[i]?.lat,
    lng: geo[i]?.lng,
    geoQuality: geo[i]?.quality,
    company: c.company,
    birthday: c.birthday,
    notes: c.notes,
    stage: stageFor(c.pipeline, c.leadType, crm ? "New lead" : "Sphere"),
    source: cleanSource(c.source) ?? parsed.data.source,
    sourcePage: c.source && /^https?:/i.test(c.source) ? c.source : undefined,
    score: "unknown",
    qualification: {},
    leadType: c.leadType,
    externalId: c.externalId,
    tags: [...new Set([platformTag, ...(c.tags ?? [])])],
    city: c.city,
    customFields: customFieldsFor(c, parsed.data.source),
    consentEmail: recentInquiry ? "implied" : "none",
    consentSms: "none",
    consentSource: recentInquiry ? `Inquiry on ${cleanSource(c.source) ?? "website"} (imported from ${parsed.data.source})` : undefined,
    consentDate: recentInquiry ? registered!.toISOString() : undefined,
    createdAt: registered && !Number.isNaN(registered.getTime()) ? registered.toISOString() : now,
  };
  });
  await store.insertMany("contacts", rows);

  // Notes, call notes and tasks from the old CRM become one pinned note on each timeline.
  const history: Activity[] = fresh.flatMap((c, i) =>
    c.history
      ? [{ id: newId(), contactId: rows[i].id, kind: "Note" as const, note: `Imported from ${parsed.data.source}\n\n${c.history}`, pinned: true, date: (c.registeredAt ?? now).slice(0, 10), createdAt: now }]
      : [],
  );
  if (history.length) await store.insertMany("activities", history);
  return Response.json({
    added: rows.length,
    duplicates: parsed.data.contacts.length - fresh.length,
    tagged: alsoTagged.size,
    located: rows.filter((r) => r.lat != null).length,
  });
}
