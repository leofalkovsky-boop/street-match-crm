import type { Activity, Conversation, Message, Task } from "./types";

/** One touch type (calls, emails or texts) for the leads list. */
export interface Touch {
  count: number;
  /** ISO time of the latest one */
  last?: string;
}

export interface LeadStats {
  calls: Touch;
  emails: Touch;
  texts: Touch;
  /** Latest outbound touch of any kind */
  lastContact?: string;
  /** Latest thing the lead did themselves (reply, chat) */
  lastActive?: string;
  openTasks: number;
  overdueTasks: number;
  doneTasks: number;
}

const empty = (): LeadStats => ({
  calls: { count: 0 },
  emails: { count: 0 },
  texts: { count: 0 },
  openTasks: 0,
  overdueTasks: 0,
  doneTasks: 0,
});

const later = (a: string | undefined, b: string) => (!a || b > a ? b : a);
const bump = (t: Touch, at: string) => {
  t.count++;
  t.last = later(t.last, at);
};

/** Activity date (YYYY-MM-DD) as a sortable time; keeps createdAt when it's the same day. */
const activityTime = (a: Activity) => a.at ?? (a.createdAt.slice(0, 10) === a.date ? a.createdAt : `${a.date}T12:00:00.000Z`);

export function leadStats(
  activities: Activity[],
  conversations: Conversation[],
  messages: Message[],
  tasks: Task[],
  today: string,
): Map<string, LeadStats> {
  const m = new Map<string, LeadStats>();
  const get = (id: string) => {
    let s = m.get(id);
    if (!s) m.set(id, (s = empty()));
    return s;
  };

  for (const a of activities) {
    const at = activityTime(a);
    const s = get(a.contactId);
    if (a.kind === "Call") bump(s.calls, at);
    else if (a.kind === "Email") bump(s.emails, at);
    else if (a.kind === "Text") bump(s.texts, at);
    else continue;
    s.lastContact = later(s.lastContact, at);
  }

  const owner = new Map(conversations.map((c) => [c.id, c.contactId]));
  for (const msg of messages) {
    const id = owner.get(msg.conversationId);
    if (!id) continue;
    const s = get(id);
    if (msg.direction === "in") {
      s.lastActive = later(s.lastActive, msg.createdAt);
      continue;
    }
    if (!["sent", "simulated"].includes(msg.status)) continue;
    if (msg.channel === "sms") bump(s.texts, msg.createdAt);
    else if (msg.channel === "email") bump(s.emails, msg.createdAt);
    else continue;
    s.lastContact = later(s.lastContact, msg.createdAt);
  }

  for (const t of tasks) {
    if (!t.contactId) continue;
    const s = get(t.contactId);
    if (t.done) s.doneTasks++;
    else {
      s.openTasks++;
      if (t.due && t.due < today) s.overdueTasks++;
    }
  }
  return m;
}

/** Short "how long ago": 5 M, 2 H, 3 D, 2 wk, 4 mth, 1 yr. */
export function ago(iso: string | undefined, now = new Date()): string {
  if (!iso) return "";
  const mins = Math.max(0, (now.getTime() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return `${Math.floor(mins)} M`;
  const hrs = mins / 60;
  if (hrs < 24) return `${Math.floor(hrs)} H`;
  const days = hrs / 24;
  if (days < 14) return `${Math.floor(days)} D`;
  if (days < 60) return `${Math.floor(days / 7)} wk`;
  if (days < 365) return `${Math.floor(days / 30.4)} mth`;
  return `${Math.floor(days / 365)} yr`;
}

/** Colour band for "last contact": fresh within a week, cooling within a month, cold after. */
export function freshness(iso: string | undefined, now = new Date()): "fresh" | "cooling" | "cold" | "never" {
  if (!iso) return "never";
  const days = (now.getTime() - new Date(iso).getTime()) / 86_400_000;
  return days <= 7 ? "fresh" : days <= 30 ? "cooling" : "cold";
}

/** Two-letter initials for the avatar. */
export function initials(name: string) {
  const parts = name.replace(/[^\p{L}\s'-]/gu, " ").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return ((parts[0][0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/** Stable avatar tint from the name, from a small brand-friendly set. */
const TINTS = ["#0b1b33", "#7d5f1c", "#1f4e79", "#5b3a6b", "#2f6b4f", "#8a3b2b", "#3c4a5c"];
export function tint(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TINTS[h % TINTS.length];
}
