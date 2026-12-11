import type { Contact, Task } from "@/lib/types";
import { matchesMortgage, monthsToMaturity } from "@/lib/mortgage";
import { todayToronto } from "@/lib/dates";

export const PAGE_SIZE = 50;
export const SORTS = { active: "Most active lately", newest: "Newest first", oldest: "Oldest first", name: "Name A–Z", contacted: "Least recently contacted", priority: "Priority", maturity: "Mortgage maturity (soonest)" } as const;
export type SortKey = keyof typeof SORTS;

export interface ContactFilter {
  q?: string;
  stage?: string;
  source?: string;
  tag?: string;
  priority?: string; // "1" | "2" | "3" | "any"
  score?: string;
  leadType?: string;
  tasks?: string; // "open" | "overdue"
  alerts?: string; // "on" | "off" (Street Match alerts)
  campaign?: string; // a campaign id, "any" (on a drip) or "none"
  mortgage?: string; // see MORTGAGE_FILTERS
  rateMin?: string; // %
  rateMax?: string; // %
  lender?: string;
  sort?: SortKey;
}

const FILTER_KEYS = ["q", "stage", "source", "tag", "priority", "score", "leadType", "tasks", "alerts", "campaign", "mortgage", "rateMin", "rateMax", "lender", "sort"] as const;

export function filterFromParams(sp: Record<string, string | string[] | undefined> | URLSearchParams): ContactFilter {
  const get = (k: string) => {
    const v = sp instanceof URLSearchParams ? sp.get(k) : sp[k];
    return (Array.isArray(v) ? v[0] : v ?? "").trim().slice(0, 120) || undefined;
  };
  const f: ContactFilter = {};
  for (const k of FILTER_KEYS) {
    const v = get(k);
    if (v) (f as Record<string, string>)[k] = v;
  }
  if (f.sort && !(f.sort in SORTS)) delete f.sort;
  return f;
}

export function filterToQuery(f: ContactFilter, extra: Record<string, string> = {}) {
  const p = new URLSearchParams();
  for (const k of FILTER_KEYS) if (f[k]) p.set(k, String(f[k]));
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  return p.toString();
}

export const isFiltered = (f: ContactFilter) => FILTER_KEYS.some((k) => k !== "sort" && f[k]);

export interface TaskCounts {
  open: number;
  overdue: number;
}

export function taskCounts(tasks: Task[], today: string): Map<string, TaskCounts> {
  const m = new Map<string, TaskCounts>();
  for (const t of tasks) {
    if (t.done || !t.contactId) continue;
    const c = m.get(t.contactId) ?? { open: 0, overdue: 0 };
    c.open++;
    if (t.due && t.due < today) c.overdue++;
    m.set(t.contactId, c);
  }
  return m;
}

export function applyFilter(contacts: Contact[], f: ContactFilter, counts: Map<string, TaskCounts>, prime?: number): Contact[] {
  const today = todayToronto();
  const q = f.q?.toLowerCase();
  const out = contacts.filter((c) => {
    if (q && ![c.name, c.email, c.phone, c.address, c.postal, c.city, c.company, c.source, c.stage, c.leadType, ...(c.tags ?? []), c.mortgage?.lender, c.mortgage?.product].join(" ").toLowerCase().includes(q)) return false;
    if (!matchesMortgage(c, f, today, prime)) return false;
    if (f.stage && c.stage !== f.stage) return false;
    if (f.source && c.source !== f.source) return false;
    if (f.tag && !(c.tags ?? []).includes(f.tag)) return false;
    if (f.leadType && c.leadType !== f.leadType) return false;
    if (f.score && c.score !== f.score) return false;
    if (f.priority === "any" ? !c.priority : f.priority && String(c.priority ?? "") !== f.priority) return false;
    if (f.tasks === "open" && !counts.get(c.id)?.open) return false;
    if (f.tasks === "overdue" && !counts.get(c.id)?.overdue) return false;
    if (f.alerts === "on" && !c.homeAlerts?.some((a) => a.active)) return false;
    if (f.alerts === "off" && c.homeAlerts?.some((a) => a.active)) return false;
    if (f.campaign === "any" ? !c.campaignId : f.campaign === "none" ? !!c.campaignId : f.campaign && c.campaignId !== f.campaign) return false;
    return true;
  });
  const by: Record<SortKey, (a: Contact, b: Contact) => number> = {
    newest: (a, b) => b.createdAt.localeCompare(a.createdAt) || a.name.localeCompare(b.name),
    oldest: (a, b) => a.createdAt.localeCompare(b.createdAt),
    name: (a, b) => a.name.localeCompare(b.name),
    contacted: (a, b) => (a.lastContactedAt ?? "").localeCompare(b.lastContactedAt ?? "") || a.name.localeCompare(b.name),
    priority: (a, b) => (a.priority ?? 9) - (b.priority ?? 9) || b.createdAt.localeCompare(a.createdAt),
    // Last time they were on your websites (AgentLocator history), most recent first; never-active last.
    maturity: (a, b) => {
      const ma = a.mortgage ? monthsToMaturity(a.mortgage, today) : undefined;
      const mb = b.mortgage ? monthsToMaturity(b.mortgage, today) : undefined;
      return (a.mortgage?.maturityDate ?? "9999").localeCompare(b.mortgage?.maturityDate ?? "9999") || (ma ?? 0) - (mb ?? 0);
    },
    active: (a, b) => (b.lastActiveAt ?? "").localeCompare(a.lastActiveAt ?? "") || (b.propertyViews?.length ?? 0) - (a.propertyViews?.length ?? 0),
  };
  return out.sort(by[f.sort ?? "newest"]);
}

/** Distinct values for the filter menus, most common first. */
export function facets(contacts: Contact[]) {
  const count = (vals: (string | undefined)[]) => {
    const m = new Map<string, number>();
    for (const v of vals) if (v) m.set(v, (m.get(v) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([v]) => v);
  };
  return {
    sources: count(contacts.map((c) => c.source)),
    tags: count(contacts.flatMap((c) => c.tags ?? [])),
    leadTypes: count(contacts.map((c) => c.leadType)),
  };
}

export const money = (n?: number) => (n == null ? "" : n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(n % 1_000_000 ? 2 : 0)}M` : n >= 1000 ? `$${Math.round(n / 1000)}K` : `$${n}`);

export function priceRange(c: Contact) {
  if (c.priceMin == null && c.priceMax == null) return "";
  if (c.priceMin != null && c.priceMax != null) return `${money(c.priceMin)}–${money(c.priceMax)}`;
  return c.priceMin != null ? `${money(c.priceMin)}+` : `up to ${money(c.priceMax)}`;
}

const csvCell = (v: unknown) => {
  const s = v == null ? "" : Array.isArray(v) ? v.join("; ") : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function contactsCsv(rows: Contact[]) {
  const cols: [string, (c: Contact) => unknown][] = [
    ["Name", (c) => c.name],
    ["Email", (c) => c.email],
    ["Phone", (c) => c.phone],
    ["Address", (c) => c.address],
    ["Postal code", (c) => c.postal],
    ["City", (c) => c.city],
    ["Stage", (c) => c.stage],
    ["Lead type", (c) => c.leadType],
    ["Source", (c) => c.source],
    ["Score", (c) => c.score],
    ["Priority", (c) => (c.priority ? `${c.priority}` : "")],
    ["Tags", (c) => c.tags],
    ["Price min", (c) => c.priceMin],
    ["Price max", (c) => c.priceMax],
    ["Timeline", (c) => c.timeline],
    ["Birthday", (c) => c.birthday],
    ["Wedding anniversary", (c) => c.weddingAnniversary],
    ["Purchase date", (c) => c.purchaseDate],
    ["Email consent", (c) => c.consentEmail],
    ["Text consent", (c) => c.consentSms],
    ["Unsubscribed", (c) => c.unsubscribedAt],
    ["Created", (c) => c.createdAt.slice(0, 10)],
    ["Last contacted", (c) => c.lastContactedAt?.slice(0, 10)],
  ];
  return "﻿" + [cols.map(([h]) => h).join(","), ...rows.map((c) => cols.map(([, f]) => csvCell(f(c))).join(","))].join("\r\n");
}
