/**
 * Turns AgentLocator e-campaigns (Campaigns/GetCampaignById) into Street Match drips.
 * Node actions: 0 start, 1 email, 4 text, 5 task (becomes a call), 2 "assign another campaign" (noted as a task).
 * Waits are relative to the previous step: mm = minutes, h = hours, d = days, w = weeks, m = months.
 */
import type { CampaignStep, LeadKind } from "@/lib/types";

export interface AlNode {
  NodeAction: number;
  NodeType?: number;
  CampaignTreeOrderNumber?: number;
  NodeCampaignTreeBranchNumber?: number;
  NodeMetaData?: string | null;
}
export interface AlCampaign {
  CampaignId: number;
  CampaignName: string;
  AutoAssignmentConfigurationId?: number | null;
  CampaignNodes: AlNode[];
}
interface Meta {
  Content?: string | null;
  Subject?: string | null;
  Title?: string | null;
  WaitNumber?: number | null;
  WaitPeriod?: string | null;
}

export interface Agent {
  first: string;
  last: string;
  email?: string;
  phone?: string;
  website: string;
}

const ENT: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", hellip: "…", eacute: "é", reg: "®", copy: "©", trade: "™" };

/** Email HTML to readable plain text: paragraphs and line breaks kept, links written as "text (url)". */
export function htmlToText(html: string): string {
  let s = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(style|script|head|title)[\s\S]*?<\/\1>/gi, "")
    .replace(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, inner: string) => {
      const text = inner.replace(/<[^>]+>/g, "").trim();
      if (!text) return "";
      if (/^mailto:|^tel:/i.test(href) || href.includes("[")) return text;
      const clean = text.replace(/^https?:\/\//, "").replace(/\/$/, "");
      return href.replace(/^https?:\/\//, "").replace(/\/$/, "") === clean ? text : `${text} (${href})`;
    })
    .replace(/<img\b[^>]*>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n• ")
    .replace(/<\/(p|div|h[1-6]|li|tr|table|ul|ol|blockquote)>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENT[n.toLowerCase()] ?? m);
  s = s
    .split("\n")
    .map((l) => l.replace(/[ \t ]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return s;
}

/** AgentLocator merge fields to Street Match ones ({first}, {city}, {agent}) or fixed values. */
export function mapTokens(text: string, a: Agent): string {
  const fixed: Record<string, string> = {
    firstname: "{first}",
    fullname: "{name}",
    name: "{name}",
    signature: "{agent}",
    agentfirstname: a.first,
    userfirstname: a.first,
    agentlastname: a.last,
    userlastname: a.last,
    agentname: "{agent}",
    mostviewedcity: "{city}",
    city: "{city}",
    leadvisitedusersite: a.website,
    leadvisiteduserwebsite: a.website,
    downloadleadapplink: a.website,
    email: a.email ?? "",
    phone: a.phone ?? "",
    pricerange: "your price range",
    lookedatpricerange: "your price range",
    allpropertytypes: "homes",
    propertytype: "home",
    campaign: "",
    endif: "",
  };
  return text
    .replace(/\[([A-Za-z ]{2,30})\]/g, (m, k: string) => fixed[k.replace(/\s/g, "").toLowerCase()] ?? m)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/ {2,}/g, " ");
}

const DAYS: Record<string, number> = { mm: 1 / 1440, min: 1 / 1440, h: 1 / 24, hh: 1 / 24, d: 1, dd: 1, w: 7, ww: 7, m: 30, mo: 30, M: 30 };

/** Lead kind for AgentLocator's auto-assigned campaigns, guessed from the name. */
export function kindFor(name: string): LeadKind | undefined {
  const n = name.toLowerCase();
  if (/landlord/.test(n)) return "landlord";
  if (/rental|renter/.test(n)) return "renter";
  if (/seller/.test(n)) return "seller";
  if (/buyer/.test(n)) return "buyer";
  return undefined;
}

export function toDrip(raw: AlCampaign, agent: Agent): { name: string; steps: CampaignStep[]; autoKind?: LeadKind; skipped: number } {
  const nodes = [...raw.CampaignNodes]
    .filter((n) => !n.NodeCampaignTreeBranchNumber) // main path only
    .sort((a, b) => (a.CampaignTreeOrderNumber ?? 0) - (b.CampaignTreeOrderNumber ?? 0));
  let days = 0;
  let skipped = 0;
  const steps: CampaignStep[] = [];
  for (const n of nodes) {
    if (n.NodeAction === 0) continue;
    let m: Meta = {};
    try {
      m = (JSON.parse(n.NodeMetaData || "{}") as Meta) ?? {};
    } catch {
      /* not JSON */
    }
    days += (m.WaitNumber ?? 0) * (DAYS[m.WaitPeriod ?? ""] ?? (m.WaitPeriod ? 1 : 0));
    const day = Math.round(days);
    const body = mapTokens(htmlToText(m.Content ?? ""), agent);
    const subject = mapTokens((m.Subject ?? m.Title ?? "").trim(), agent);
    if (n.NodeAction === 1) {
      if (!body && !subject) { skipped++; continue; }
      steps.push({ day, channel: "email", subject: subject || "A note from {agent}", body, auto: true });
    } else if (n.NodeAction === 4) {
      if (!body) { skipped++; continue; }
      steps.push({ day, channel: "text", subject: "", body, auto: true });
    } else if (n.NodeAction === 5) {
      steps.push({ day, channel: "call", subject: subject || "Follow up", body: body || "Task from the AgentLocator campaign." });
    } else if (n.NodeAction === 2) {
      steps.push({ day, channel: "call", subject: "Move to the next drip", body: "In AgentLocator this step started another campaign. Choose the next drip for this lead." });
    } else skipped++;
  }
  return { name: raw.CampaignName.replace(/\s+/g, " ").trim(), steps, autoKind: raw.AutoAssignmentConfigurationId ? kindFor(raw.CampaignName) : undefined, skipped };
}
