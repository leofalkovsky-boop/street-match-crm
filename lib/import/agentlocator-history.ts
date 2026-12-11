/**
 * Turns one lead from the AgentLocator history export (made in Leo's browser) into what Street Match stores:
 * the contact's details, every timeline entry with its original time, and the homes they viewed.
 * Pure functions, so they run the same in the browser (to slim batches) and on the server (tests).
 */
import type { Activity, ViewedProperty } from "@/lib/types";

type Obj = Record<string, unknown>;
export type Lookup = Record<string, { Id?: number; Name?: string }[]>;

export interface RawLead {
  guid: string;
  profile?: Obj;
  timeline?: { id?: string; type?: string; date?: string; isPinned?: boolean; data?: Obj }[];
  propertyActivity?: { Properties?: Obj[] } | null;
  error?: string;
}

export interface HistoryContact {
  externalId: string;
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  postal?: string;
  tags: string[];
  leadType?: string;
  pipeline?: string;
  source?: string;
  registeredAt?: string;
  lastActiveAt?: string;
  lastContactAt?: string;
  description?: string;
  extraFields: Record<string, string>;
}

export type HistoryActivity = Omit<Activity, "id" | "contactId" | "createdAt">;

export interface HistoryLead {
  contact: HistoryContact;
  activities: HistoryActivity[];
  propertyViews: ViewedProperty[];
}

const str = (v: unknown, max = 300) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && !Number.isNaN(Number(v)) ? Number(v) : undefined);

/** AgentLocator dates come with or without a zone; without one they are UTC. */
export function isoFrom(v: unknown): string | undefined {
  if (typeof v !== "string" || !v) return undefined;
  const s = /[zZ]|[+-]\d{2}:?\d{2}$/.test(v) ? v : `${v}Z`;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

/** The day in Toronto, YYYY-MM-DD. */
export function torontoDay(iso: string) {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
}

/** Email HTML → readable text. */
export function htmlToText(html: string, max = 3000) {
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&quot;|&ldquo;|&rdquo;/g, '"')
    .replace(/&[a-z]+;/gi, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim()
    .slice(0, max);
}

const nameOf = (lookup: Lookup, list: string, id: unknown) => {
  const n = num(id);
  if (n === undefined) return undefined;
  return lookup[list]?.find((x) => x.Id === n)?.Name;
};

export function toHistory(raw: RawLead, lookup: Lookup): HistoryLead | null {
  const p = raw.profile;
  if (!p) return null;
  const info = (p.leadInfo ?? {}) as Obj;
  const data = (p.leadData ?? {}) as Obj;
  const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v as Obj[]) : []);
  const addr = arr(p.leadAddresses)[0] ?? {};
  const fullName = str(info.fullName, 160) ?? ([str(info.firstName), str(info.lastName)].filter(Boolean).join(" ") || undefined);
  const email = str(info.email, 200)?.toLowerCase();
  const phone = str(info.phoneNumber, 40);

  const extraFields: Record<string, string> = {};
  const add = (k: string, v: unknown) => {
    const s = str(v, 300);
    if (s) extraFields[k] = s;
  };
  add("AgentLocator status", nameOf(lookup, "LeadStatuses", data.Status));
  add("AgentLocator rating", nameOf(lookup, "LeadRatings", data.LeadRating));
  add("Ref. source", data.RefSource);
  add("Religion", nameOf(lookup, "Religions", data.Religion) === "Unknown" ? undefined : nameOf(lookup, "Religions", data.Religion));
  for (const [section, label] of [["leadBuyerInfo", "Buyer"], ["leadSellerInfo", "Seller"]] as const) {
    const sec = (p[section] ?? {}) as Obj;
    for (const [k, v] of Object.entries(sec)) {
      const s = typeof v === "object" && v ? str((v as Obj).Name ?? (v as Obj).name ?? (v as Obj).Value ?? (v as Obj).value) : str(v);
      if (s) extraFields[`${label}: ${k.replace(/([a-z])([A-Z])/g, "$1 $2")}`] = s;
    }
  }
  for (const f of arr(p.leadCustomFields)) {
    const k = str(f.name ?? f.Name ?? f.label ?? f.Label, 60);
    const v = str(f.value ?? f.Value, 300);
    if (k && v) extraFields[k] = v;
  }
  // Saved searches come as { items: [...] } (or a plain list in older data).
  const ss = p.leadSavedSearches as { items?: Obj[] } | Obj[] | undefined;
  const ssItems = Array.isArray(ss) ? ss : Array.isArray(ss?.items) ? ss.items : [];
  const searches = ssItems
    .map((x) => {
      const name = str(x.name ?? x.Name ?? x.title, 120);
      if (!name) return undefined;
      const sent = num(x.numberOfSentEmails);
      const status = str(x.campaignStatus, 30);
      return `${name}${status ? ` (${status === "InProgress" ? "active" : status.toLowerCase()}` : ""}${sent ? `${status ? ", " : " ("}${sent} emails sent` : ""}${status || sent ? ")" : ""}`;
    })
    .filter(Boolean);
  if (searches.length) extraFields["Saved searches"] = searches.join(" · ").slice(0, 300);

  const contact: HistoryContact = {
    externalId: String(str(info.leadId) ?? raw.guid),
    name: fullName || email || phone || "AgentLocator lead",
    email,
    phone,
    address: [str(addr.StreetAddress, 200), str(addr.Unit, 20) ? `Unit ${str(addr.Unit, 20)}` : undefined].filter(Boolean).join(", ") || undefined,
    city: str(addr.City, 80),
    postal: str(addr.PostalCode, 10),
    tags: arr(p.leadTags).map((t) => str(t.name, 40)).filter((t): t is string => !!t),
    leadType: nameOf(lookup, "LeadTypes", data.LeadType),
    pipeline: (lookup.Pipelines ?? []).find((x) => x.Id === num(info.pipelineStatus))?.Name,
    source: nameOf(lookup, "CompanySources", data.Source),
    registeredAt: isoFrom(data.RegisteredAtUTC),
    lastActiveAt: isoFrom(info.lastActiveDate),
    lastContactAt: isoFrom(info.lastContactDate),
    description: typeof info.description === "string" ? info.description.slice(0, 2000) : undefined,
    extraFields,
  };

  // Homes they looked at, keyed by MLS number so timeline entries can show the address.
  const props = arr(raw.propertyActivity?.Properties);
  const propertyViews: ViewedProperty[] = props
    .map((x) => ({
      address: [str(x.Address, 200), str(x.City, 80)].filter(Boolean).join(", "),
      city: str(x.City, 80),
      community: str(x.Community, 80),
      mls: str(x.MLSNumber, 20),
      price: num(x.Price),
      views: num(x.Views),
      photosViewed: num(x.NumberOfViewedImages),
      lastViewed: isoFrom(x.LastViewDate),
      beds: num(x.NumberOfBedrooms),
      baths: num(x.NumberOfBathrooms),
      type: str(x.TypeOfHome, 40),
      saved: x.Saved === true || undefined,
      soldPrice: num(x.SoldPrice),
      soldDate: isoFrom(x.SoldDate),
      image: str(x.ImagePath, 300),
    }))
    .filter((v) => v.address)
    .sort((a, b) => (b.lastViewed ?? "").localeCompare(a.lastViewed ?? ""));
  const byMls = new Map(propertyViews.filter((v) => v.mls).map((v) => [v.mls!, v]));

  const activities: HistoryActivity[] = [];
  for (const it of Array.isArray(raw.timeline) ? raw.timeline : []) {
    const d = (it.data ?? {}) as Obj;
    const at = isoFrom(d.createdAt) ?? isoFrom(d.sentAt) ?? isoFrom(d.sentOnDateTime) ?? isoFrom(it.date);
    if (!at) continue;
    const ext = `al:${it.type}:${str(d.id) ?? it.id ?? at}`;
    const base = { at, date: torontoDay(at), source: "AgentLocator", externalId: ext.slice(0, 120) };
    switch (it.type) {
      case "note": {
        const text = htmlToText(String(d.content ?? ""), 4000);
        if (!text) continue;
        activities.push({ ...base, kind: d.isSystem ? "System" : "Note", note: text, pinned: !d.isSystem && (d.isPinned === true || it.isPinned === true) ? true : undefined });
        break;
      }
      case "sms": {
        const text = String(d.content ?? "").trim().slice(0, 2000);
        if (!text) continue;
        activities.push({ ...base, kind: "Text", note: text, meta: { direction: d.outbound === false ? "in" : "out", status: str(d.status, 30), bot: d.isSentByBot === true || undefined } });
        break;
      }
      case "email": {
        const subject = str(d.subject, 200);
        const body = htmlToText(String(d.body ?? ""), 3000);
        activities.push({
          ...base,
          kind: "Email",
          note: [subject, body].filter(Boolean).join("\n\n") || "(no content)",
          meta: { direction: /^(in|incoming|inbound|received)/i.test(String(d.direction ?? "")) ? "in" : "out", status: str(d.status, 30), subject },
        });
        break;
      }
      case "call": {
        const result = str(d.callResult ?? d.result ?? d.status, 40);
        const secs = num(d.durationInSeconds);
        const len = secs ? ` · ${Math.floor(secs / 60)}:${String(Math.round(secs % 60)).padStart(2, "0")}` : "";
        const text = htmlToText(String(d.description ?? d.content ?? d.note ?? ""), 2000);
        const rec = str(d.callRecordingUrl, 300);
        activities.push({
          ...base,
          kind: "Call",
          note: [`${result ?? "Call"}${len}`, text, rec ? `Recording: ${rec}` : ""].filter(Boolean).join("\n"),
          meta: { direction: d.isIncoming === true ? "in" : "out", status: result },
        });
        break;
      }
      case "propertyViewed":
      case "propertyLiked": {
        const mls = str(d.mlsNumber, 20);
        const v = mls ? byMls.get(mls) : undefined;
        const what = v ? `${v.address}${v.price ? ` · $${v.price.toLocaleString("en-CA")}` : ""} (MLS ${mls})` : `MLS ${mls ?? "?"}`;
        const n = num(d.numberOfViews);
        activities.push({
          ...base,
          kind: it.type === "propertyLiked" ? "Property liked" : "Property view",
          note: it.type === "propertyLiked" ? `Liked ${what}` : `Viewed ${what}${n && n > 1 ? ` · ${n} times` : ""}`,
          meta: { mls, url: str(d.url, 300), views: n },
        });
        break;
      }
      case "leadActivity":
        activities.push({ ...base, kind: "Website visit", note: str(d.description, 500) ?? "Active on the website" });
        break;
      case "pipelineChanged":
        activities.push({ ...base, kind: "Stage change", note: `Stage: ${str(d.oldValue, 60) ?? "?"} → ${str(d.newValue, 60) ?? "?"}` });
        break;
      default: {
        // Anything new keeps its readable fields rather than being dropped.
        const text = Object.entries(d)
          .filter(([k, v]) => !/id$/i.test(k) && (typeof v === "string" || typeof v === "number") && String(v).trim())
          .map(([k, v]) => `${k}: ${typeof v === "string" ? htmlToText(v, 300) : v}`)
          .join("\n")
          .slice(0, 2000);
        activities.push({ ...base, kind: "System", note: `${it.type ?? "Activity"}${text ? `\n${text}` : ""}` });
      }
    }
  }
  return { contact, activities, propertyViews };
}
