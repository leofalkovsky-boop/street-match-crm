import "server-only";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { todayToronto } from "@/lib/dates";
import { fillTemplate } from "@/lib/campaigns";
import { canAutoSendNow, leadKind, smsWithId } from "@/lib/drip-rules";
import type { Contact, Task, TaskKind } from "@/lib/types";

const addDays = (day: string, n: number) => {
  const d = new Date(day + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Put a contact on a drip: every step becomes a task (auto steps send themselves when due). One drip at a time. */
export async function enrollInCampaign(contactIds: string[], campaignId: string) {
  const store = getStore();
  const camp = await store.get("campaigns", campaignId);
  if (!camp) return 0;
  const s = await store.getSettings();
  const start = todayToronto();
  const byId = new Map((await store.list("contacts")).map((c) => [c.id, c]));
  let n = 0;
  for (const id of contactIds) {
    const c = byId.get(id);
    if (!c || c.unsubscribedAt) continue;
    if (c.campaignId) await stopDrip(c.id);
    const tasks: Task[] = camp.steps.map((st) => {
      const kind: TaskKind = st.channel === "call" ? "Call" : st.channel === "email" ? "Email" : "Text";
      const body = fillTemplate(st.body, c, s.agentName);
      const subject = fillTemplate(st.subject, c, s.agentName);
      return {
        id: newId(),
        contactId: c.id,
        campaignId: camp.id,
        kind,
        title: kind === "Call" ? subject || "Call" : kind === "Email" ? `Email: ${subject}` : `Text: ${body.slice(0, 50)}${body.length > 50 ? "…" : ""}`,
        subject: kind === "Email" ? subject : undefined,
        body: kind === "Call" ? undefined : body,
        notes: kind === "Call" ? body : undefined,
        auto: kind !== "Call" && !!st.auto,
        due: addDays(start, st.day),
        done: false,
        createdAt: nowIso(),
      };
    });
    await store.insertMany("tasks", tasks);
    await store.update("contacts", c.id, { campaignId: camp.id, campaignStart: start });
    n++;
  }
  return n;
}

/** Take a contact off their drip: unsent steps are removed. A reason is noted on their timeline. */
export async function stopDrip(contactId: string, reason?: string) {
  const store = getStore();
  const c = await store.get("contacts", contactId);
  for (const t of await store.list("tasks", { contactId })) if (t.campaignId && !t.done) await store.remove("tasks", t.id);
  await store.update("contacts", contactId, { campaignId: undefined, campaignStart: undefined });
  if (reason && c?.campaignId) {
    const camp = await store.get("campaigns", c.campaignId);
    await store.insert("activities", { id: newId(), contactId, kind: "Note", note: `Drip "${camp?.name ?? "campaign"}" stopped: ${reason}`, date: todayToronto(), createdAt: nowIso() });
  }
}

/** Start the drip written for this lead's kind (buyer, seller, renter, landlord), if one is set to start automatically. */
export async function autoStartDrip(contact: Contact) {
  if (contact.campaignId || contact.unsubscribedAt) return null;
  const kind = leadKind(contact.leadType, contact.stage);
  if (!kind) return null;
  const camp = (await getStore().list("campaigns")).find((k) => k.leadTypes?.includes(kind));
  if (!camp) return null;
  await enrollInCampaign([contact.id], camp.id);
  return camp.name;
}

/**
 * Send drip steps that are due and set to go automatically. Weekdays 10 am–7 pm Toronto only.
 * Stops a drip when the lead replied, unsubscribed or their deal went firm. Steps for someone without
 * consent stay on Leo's task list instead of sending (CASL). Nothing leaves unless LIVE_SENDING=true.
 */
export async function runDripSends(now = new Date()) {
  const store = getStore();
  if (!canAutoSendNow(now)) return { sent: 0, stopped: 0, held: 0, reason: "Outside sending hours (weekdays 10 am–7 pm)" };
  const today = todayToronto();
  const due = (await store.list("tasks", { done: false })).filter((t) => t.auto && t.campaignId && t.contactId && t.due && t.due <= today);
  if (!due.length) return { sent: 0, stopped: 0, held: 0 };
  const s = await store.getSettings();
  const { canEmail } = await import("@/lib/email/send");
  const { sendEmail, sendSms } = await import("@/lib/channels");
  const { unsubscribeUrl } = await import("@/lib/email/unsubscribe");
  const [conversations, messages, deals] = await Promise.all([store.list("conversations"), store.list("messages"), store.list("deals")]);
  const convOwner = new Map(conversations.map((c) => [c.id, c.contactId]));
  const repliedAt = new Map<string, string>();
  for (const m of messages) {
    const who = convOwner.get(m.conversationId);
    if (m.direction === "in" && who && (repliedAt.get(who) ?? "") < m.createdAt) repliedAt.set(who, m.createdAt);
  }
  const firm = new Set(deals.filter((d) => d.stage === "Firm" || d.stage === "Closed").map((d) => d.contactId));

  const result = { sent: 0, stopped: 0, held: 0 };
  const checked = new Map<string, Contact | null>();
  for (const t of due) {
    if (!checked.has(t.contactId!)) {
      const c = await store.get("contacts", t.contactId!);
      let stop: string | undefined;
      if (!c) stop = "contact removed";
      else if (c.campaignId !== t.campaignId) stop = "no longer on this drip";
      else if (c.unsubscribedAt) stop = "they unsubscribed";
      else if (firm.has(c.id)) stop = "their deal is firm";
      else if ((repliedAt.get(c.id) ?? "") >= (c.campaignStart ?? "9999")) stop = "they replied, so it's over to you";
      if (stop && c) {
        await stopDrip(c.id, stop);
        result.stopped++;
      }
      checked.set(t.contactId!, stop ? null : c);
    }
    const c = checked.get(t.contactId!);
    if (!c) continue;

    const hold = async (why: string) => {
      await store.update("tasks", t.id, { auto: false, notes: [t.notes, `Not sent automatically: ${why}. Send it yourself if appropriate.`].filter(Boolean).join("\n") });
      result.held++;
    };
    let r;
    let label: string;
    if (t.kind === "Email") {
      if (!canEmail(c)) {
        await hold(c.email ? "no email consent on file" : "no email address");
        continue;
      }
      const footer = `\n\n--\n${s.agentName}, ${s.agentTitle}\n${s.brokerage}${s.mailingAddress ? `\n${s.mailingAddress}` : ""}\n${s.agentEmail}\nUnsubscribe: ${unsubscribeUrl(c.id)}`;
      r = await sendEmail(c.email!, t.subject ?? "", (t.body ?? "") + footer, s);
      label = `Email: ${t.subject}`;
    } else {
      if (!c.phone || !(c.consentSms === "express" || c.consentSms === "implied")) {
        await hold(c.phone ? "no text consent on file" : "no mobile number");
        continue;
      }
      r = await sendSms(c.phone, smsWithId(t.body ?? "", s.agentName, s.brokerage));
      label = `Text: ${t.body}`;
    }
    if (r.status === "failed") {
      await store.update("tasks", t.id, { notes: [t.notes, `Automatic send failed: ${r.note ?? "unknown error"}`].filter(Boolean).join("\n") });
      continue;
    }
    await store.update("tasks", t.id, { done: true, doneAt: nowIso() });
    await store.insert("activities", { id: newId(), contactId: c.id, kind: t.kind === "Email" ? "Email" : "Text", note: `${r.status === "simulated" ? "[Test mode, not sent] " : ""}Drip ${label}`, date: today, createdAt: nowIso() });
    if (r.status === "sent") await store.update("contacts", c.id, { lastContactedAt: nowIso() });
    result.sent++;
  }
  return result;
}
