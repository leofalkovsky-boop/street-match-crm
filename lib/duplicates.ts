import type { Contact } from "@/lib/types";

/** Name key: accents, titles and punctuation removed ("Dr. José Smith" → "josesmith"). */
export function nameKey(name?: string) {
  const s = (name ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b(mr|mrs|ms|miss|dr|jr|sr)\b\.?/g, "")
    .replace(/[^a-z]/g, "");
  return s.length >= 5 ? s : "";
}
export const phoneKey = (p?: string) => {
  const d = (p ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return d.length >= 10 ? d : "";
};
const emailKey = (e?: string) => (e ?? "").trim().toLowerCase();

export interface DuplicateGroup {
  key: string;
  reason: "Same email" | "Same phone" | "Same name";
  contacts: Contact[];
  /** Safe to merge without looking: the extra records add no conflicting email or phone. */
  safe: boolean;
}

const contactInfo = (c: Contact) => [emailKey(c.email), phoneKey(c.phone)].filter(Boolean);

/** Groups of contacts that are probably the same person, strongest reason first. */
export function findDuplicates(contacts: Contact[]): DuplicateGroup[] {
  const seen = new Set<string>();
  const groups: DuplicateGroup[] = [];
  const build = (reason: DuplicateGroup["reason"], keyOf: (c: Contact) => string) => {
    const by = new Map<string, Contact[]>();
    for (const c of contacts) {
      const k = keyOf(c);
      if (k) by.set(k, [...(by.get(k) ?? []), c]);
    }
    for (const [k, list] of by) {
      if (list.length < 2) continue;
      const id = list.map((c) => c.id).sort().join(",");
      if (seen.has(id)) continue;
      seen.add(id);
      // Same name is only "safe" when at most one record has an email/phone, or they all share it.
      const infos = list.map(contactInfo).filter((x) => x.length);
      const distinct = new Set(infos.map((x) => x.join("|")));
      // Two same-name records from the same platform are usually two different people.
      const sameSource = new Set(list.map((c) => c.source)).size < list.length;
      const safe = reason !== "Same name" || (distinct.size <= 1 && !sameSource);
      groups.push({ key: `${reason}:${k}`, reason, contacts: primaryFirst(list), safe });
    }
  };
  build("Same email", (c) => emailKey(c.email));
  build("Same phone", (c) => phoneKey(c.phone));
  build("Same name", (c) => nameKey(c.name));
  return groups;
}

/** The record to keep: the one with the most contact details and history. */
export function primaryFirst(list: Contact[]) {
  const score = (c: Contact) => (c.email ? 4 : 0) + (c.phone ? 4 : 0) + (c.address ? 2 : 0) + (c.lastContactedAt ? 1 : 0) + (c.tags?.length ?? 0) * 0.1;
  return [...list].sort((a, b) => score(b) - score(a) || a.createdAt.localeCompare(b.createdAt));
}

/** Combines several records into the first one's fields, filling gaps and joining tags, notes and custom fields. */
export function mergedFields(primary: Contact, others: Contact[]): Partial<Contact> {
  const out: Partial<Contact> = {};
  const fill = <K extends keyof Contact>(k: K) => {
    if (primary[k] == null || primary[k] === "") {
      const v = others.find((o) => o[k] != null && o[k] !== "")?.[k];
      if (v != null) (out as Record<string, unknown>)[k] = v;
    }
  };
  for (const k of ["email", "phone", "address", "postal", "lat", "lng", "geoQuality", "addressType", "city", "company", "birthday", "weddingAnniversary", "leadType", "priceMin", "priceMax", "timeline", "purchasePrice", "purchaseDate", "mortgageBalance", "mortgageRenewal", "lastContactedAt", "sourcePage", "externalId", "priority", "campaignId", "campaignStart", "refSource", "ownsOrRents", "houseToSell", "homePhone", "workPhone"] as const) fill(k);
  const all = [primary, ...others];
  const tags = [...new Set(all.flatMap((c) => c.tags ?? []))];
  if (tags.length) out.tags = tags;
  const notes = [...new Set(all.map((c) => c.notes?.trim()).filter(Boolean))];
  if (notes.length > 1) out.notes = notes.join("\n\n").slice(0, 4000);
  const cf = Object.assign({}, ...others.map((o) => o.customFields ?? {}), primary.customFields ?? {});
  if (Object.keys(cf).length) out.customFields = cf;
  const extra = all.flatMap((c) => c.additionalContacts ?? []);
  if (extra.length) out.additionalContacts = extra.slice(0, 20);
  const alerts = all.flatMap((c) => c.homeAlerts ?? []);
  if (alerts.length) out.homeAlerts = alerts;
  // Strongest consent wins; an opt-out anywhere stays an opt-out.
  const rank = { express: 2, implied: 1, none: 0 } as const;
  for (const k of ["consentEmail", "consentSms"] as const) {
    const best = all.map((c) => c[k] ?? "none").sort((a, b) => rank[b] - rank[a])[0];
    if (best !== (primary[k] ?? "none")) out[k] = best;
  }
  const unsub = all.map((c) => c.unsubscribedAt).find(Boolean);
  if (unsub && !primary.unsubscribedAt) out.unsubscribedAt = unsub;
  const earliest = all.map((c) => c.createdAt).sort()[0];
  if (earliest !== primary.createdAt) out.createdAt = earliest;
  return out;
}
