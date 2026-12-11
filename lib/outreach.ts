"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { deliver, toE164 } from "@/lib/channels";
import { fillTemplate } from "@/lib/campaigns";
import { GOALS, type GoalKey } from "@/lib/outreach-goals";
import type { Channel, Contact } from "@/lib/types";

/** How Leo's own message can reach this contact: text first (if allowed), then email. */
export async function reachBy(c: Contact, prefer: "auto" | "sms" | "email"): Promise<Channel | null> {
  const sms = !!toE164(c.phone) && c.consentSms !== "none";
  const email = !!c.email && c.consentEmail !== "none";
  if (c.unsubscribedAt) return null;
  if (prefer === "email") return email ? "email" : sms ? "sms" : null;
  if (prefer === "sms") return sms ? "sms" : email ? "email" : null;
  return sms ? "sms" : email ? "email" : null;
}

/** Leo starts (or restarts) conversations; Ava can handle the replies with a goal. */
export async function startOutreach(form: FormData) {
  const ids = String(form.get("ids") ?? "").split(",").filter(Boolean).slice(0, 200);
  const prefer = (["sms", "email"].includes(String(form.get("channel"))) ? form.get("channel") : "auto") as "auto" | "sms" | "email";
  const message = String(form.get("message") ?? "").trim().slice(0, 1500);
  const subject = String(form.get("subject") ?? "").trim().slice(0, 150) || "Checking in";
  const ava = form.get("ava") === "on";
  const goalKey = String(form.get("goal") ?? "mortgage") as GoalKey | "custom";
  const goal = goalKey === "custom" ? String(form.get("customGoal") ?? "").trim().slice(0, 600) : GOALS[goalKey as GoalKey]?.goal;
  if (!ids.length || !message) return;

  const store = getStore();
  const s = await store.getSettings();
  const [contacts, convs] = await Promise.all([store.list("contacts"), store.list("conversations")]);
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const first = s.agentName.split(" ")[0];
  let sent = 0;

  for (const id of ids) {
    const c = byId.get(id);
    if (!c) continue;
    const channel = await reachBy(c, prefer);
    if (!channel) continue;
    const text = fillTemplate(message, c, s.agentName);
    const body =
      channel === "sms"
        ? `${text}${/leo/i.test(text) ? "" : ` - ${s.agentName}`}\nReply STOP to opt out.`
        : `${text}\n\n${s.agentName}\nREALTOR®, ${s.brokerage}${s.agentMobile ? `\n${s.agentMobile}` : ""}\n\nTo stop receiving emails from ${first}, just reply STOP.`;

    let conv = convs.filter((x) => x.contactId === c.id && x.channel === channel).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
    const aiStatus = ava && s.assistantEnabled ? "active" : "paused";
    if (!conv) {
      conv = await store.insert("conversations", { id: newId(), contactId: c.id, channel, aiStatus, followUpsSent: 0, createdAt: nowIso(), updatedAt: nowIso() });
    } else {
      conv = await store.update("conversations", conv.id, { aiStatus, handoffReason: undefined, handoffAt: undefined, updatedAt: nowIso() });
    }
    const q = { ...(c.qualification ?? {}) };
    if (ava && goal) q._outreach = goal;
    else delete q._outreach;
    await store.update("contacts", c.id, { qualification: q, lastContactedAt: nowIso() });

    const r = await deliver(channel, c, body, s, subject);
    await store.insert("messages", { id: newId(), conversationId: conv.id, direction: "out", author: "leo", channel, body, status: r.status, statusNote: r.note, createdAt: nowIso() });
    if (r.status === "sent" || r.status === "simulated") sent++;
  }
  revalidatePath("/inbox");
  redirect(`/inbox?started=${sent}`);
}
