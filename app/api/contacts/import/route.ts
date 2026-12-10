import { z } from "zod";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { geocodeMany } from "@/lib/geo";
import type { Contact } from "@/lib/types";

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
});
const Body = z.object({ source: z.string().max(60).default("Phone contacts"), contacts: z.array(Row).min(1).max(500) });

const digits = (p?: string) => (p ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid import batch" }, { status: 400 });
  const store = getStore();
  const existing = await store.list("contacts");
  const have = new Set<string>();
  for (const c of existing) {
    if (c.email) have.add(c.email.toLowerCase());
    if (digits(c.phone).length >= 10) have.add(digits(c.phone));
  }

  const fresh = parsed.data.contacts.filter((c) => {
    const keys = [c.email?.toLowerCase(), digits(c.phone).length >= 10 ? digits(c.phone) : undefined].filter(Boolean) as string[];
    if (keys.some((k) => have.has(k))) return false;
    keys.forEach((k) => have.add(k));
    return true;
  });

  // Only home (or untyped) addresses say where someone lives; work addresses aren't mapped.
  const toLocate = fresh.map((c) => (c.addressType !== "work" ? { address: c.address, postal: c.postal } : {}));
  const geo = await geocodeMany(toLocate);

  const now = nowIso();
  const rows: Contact[] = fresh.map((c, i) => ({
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
    stage: "Sphere",
    source: parsed.data.source,
    score: "unknown",
    qualification: {},
    consentEmail: "none",
    consentSms: "none",
    createdAt: now,
  }));
  await store.insertMany("contacts", rows);
  return Response.json({
    added: rows.length,
    duplicates: parsed.data.contacts.length - fresh.length,
    located: rows.filter((r) => r.lat != null).length,
  });
}
