"use server";

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { todayToronto } from "@/lib/dates";
import { applyFilter, filterFromParams, taskCounts } from "@/lib/contact-filter";
import { TASK_KINDS, type Contact, type ContactStage, type TaskKind } from "@/lib/types";

export type BulkResult = { ok: boolean; message: string };

const CONTACT_STAGES: ContactStage[] = ["New lead", "Active buyer", "Active seller", "Past client", "Sphere"];
const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);
const plural = (n: number, w: string) => `${n.toLocaleString()} ${w}${n === 1 ? "" : "s"}`;

/** The ticked contacts, or every contact matching the current filter when "all matching" is chosen. */
export async function selectedContacts(form: FormData): Promise<Contact[]> {
  const store = getStore();
  const all = await store.list("contacts");
  if (str(form, "scope") === "all") {
    const f = filterFromParams(new URLSearchParams(str(form, "query", 2000)));
    return applyFilter(all, f, taskCounts(await store.list("tasks"), todayToronto()));
  }
  const ids = new Set(form.getAll("ids").map(String));
  return all.filter((c) => ids.has(c.id));
}

export async function bulkContacts(_prev: BulkResult | null, form: FormData): Promise<BulkResult> {
  const store = getStore();
  const action = str(form, "action", 40);
  const value = str(form, "value", 2000);
  const people = await selectedContacts(form);
  if (!people.length) return { ok: false, message: "Tick at least one contact first." };
  const n = people.length;
  const done = (message: string): BulkResult => {
    revalidatePath("/", "layout");
    return { ok: true, message };
  };

  switch (action) {
    case "tag-add":
    case "tag-remove": {
      const tag = value.slice(0, 40);
      if (!tag) return { ok: false, message: "Type the tag first." };
      for (const c of people) {
        const tags = new Set(c.tags ?? []);
        if (action === "tag-add") tags.add(tag);
        else tags.delete(tag);
        await store.update("contacts", c.id, { tags: tags.size ? [...tags] : undefined });
      }
      return done(action === "tag-add" ? `Tagged ${plural(n, "contact")} "${tag}".` : `Removed "${tag}" from ${plural(n, "contact")}.`);
    }
    case "stage": {
      if (!CONTACT_STAGES.includes(value as ContactStage)) return { ok: false, message: "Pick a stage." };
      for (const c of people) await store.update("contacts", c.id, { stage: value as ContactStage });
      return done(`Moved ${plural(n, "contact")} to ${value}.`);
    }
    case "source": {
      if (!value) return { ok: false, message: "Type the source." };
      for (const c of people) await store.update("contacts", c.id, { source: value.slice(0, 60) });
      return done(`Set the source of ${plural(n, "contact")} to ${value.slice(0, 60)}.`);
    }
    case "priority": {
      const p = ["1", "2", "3"].includes(value) ? (Number(value) as 1 | 2 | 3) : undefined;
      for (const c of people) await store.update("contacts", c.id, { priority: p });
      return done(p ? `Pinned ${plural(n, "contact")} as priority ${p}.` : `Cleared the priority on ${plural(n, "contact")}.`);
    }
    case "note": {
      if (!value) return { ok: false, message: "Type the note." };
      const now = nowIso();
      await store.insertMany(
        "activities",
        people.map((c) => ({ id: newId(), contactId: c.id, kind: "Note" as const, note: value.slice(0, 4000), date: todayToronto(), createdAt: now })),
      );
      return done(`Added the note to ${plural(n, "contact")}.`);
    }
    case "task": {
      if (!value) return { ok: false, message: "Type what the task is." };
      const due = /^\d{4}-\d{2}-\d{2}$/.test(str(form, "due")) ? str(form, "due") : todayToronto();
      const kind = (TASK_KINDS as readonly string[]).includes(str(form, "kind")) ? (str(form, "kind") as TaskKind) : "Follow-up";
      const now = nowIso();
      await store.insertMany(
        "tasks",
        people.map((c) => ({ id: newId(), contactId: c.id, title: value.slice(0, 200).replace(/\{first\}/g, c.name.split(" ")[0] ?? ""), kind, due, done: false, createdAt: now })),
      );
      return done(`Created ${plural(n, "task")}, due ${due}.`);
    }
    case "campaign": {
      const camp = await store.get("campaigns", value);
      if (!camp) return { ok: false, message: "Pick a campaign." };
      const { enrollContacts } = await import("@/lib/actions");
      for (let i = 0; i < people.length; i += 500) {
        const f = new FormData();
        f.set("campaignId", camp.id);
        for (const c of people.slice(i, i + 500)) f.append("contactId", c.id);
        await enrollContacts(f);
      }
      return done(`Started "${camp.name}" for ${plural(n, "contact")}. Its steps are on your task list.`);
    }
    case "stop-campaign": {
      const { stopCampaign } = await import("@/lib/actions");
      let stopped = 0;
      for (const c of people.filter((p) => p.campaignId)) {
        const f = new FormData();
        f.set("contactId", c.id);
        await stopCampaign(f);
        stopped++;
      }
      return done(stopped ? `Stopped the campaign for ${plural(stopped, "contact")}.` : "None of them were in a campaign.");
    }
    case "text":
      return done(await massText(people, value));
    case "email": {
      const design = await store.get("email_designs", value);
      if (!design) return { ok: false, message: "Pick a designed email." };
      const { sendToContacts } = await import("@/lib/email/send");
      const r = await sendToContacts(design, people.map((c) => c.id).slice(0, 2000));
      const parts = [r.sent && `${r.sent} sent`, r.simulated && `${r.simulated} logged in test mode (sending is off)`, r.skipped && `${r.skipped} skipped (no email or no consent)`, r.failed && `${r.failed} failed`].filter(Boolean);
      return done(`"${design.subject}": ${parts.join(", ") || "nothing to send"}.`);
    }
    case "delete": {
      if (value !== "DELETE") return { ok: false, message: 'Type DELETE in the box to confirm.' };
      const { deleteContactData } = await import("@/lib/actions");
      for (const c of people) await deleteContactData(c.id);
      return done(`Deleted ${plural(n, "contact")} and all their data.`);
    }
    default:
      return { ok: false, message: "Choose an action." };
  }
}

/** Texts each contact who agreed to texts, during allowed hours, with Leo's name and STOP wording (CASL). */
async function massText(people: Contact[], message: string): Promise<string> {
  if (!message) return "Type the message first.";
  const { quietHoursDelay } = await import("@/lib/assistant/rules");
  if (quietHoursDelay(new Date())) return "Texts can only go out between 9 am and 8 pm Toronto time. Nothing was sent.";
  const store = getStore();
  const s = await store.getSettings();
  const { fillTemplate } = await import("@/lib/campaigns");
  const { sendSms } = await import("@/lib/channels");
  const r = { sent: 0, simulated: 0, skipped: 0, failed: 0 };
  for (const c of people.slice(0, 500)) {
    const ok = c.phone && !c.unsubscribedAt && (c.consentSms === "express" || c.consentSms === "implied");
    if (!ok) {
      r.skipped++;
      continue;
    }
    const body = `${fillTemplate(message, c, s.agentName)}\n- ${s.agentName}, ${s.brokerage.replace(/, Brokerage$/, "")}. Reply STOP to opt out.`.slice(0, 640);
    const res = await sendSms(c.phone!, body);
    r[res.status === "sent" ? "sent" : res.status === "simulated" ? "simulated" : "failed"]++;
    if (res.status !== "failed") {
      await store.insert("activities", { id: newId(), contactId: c.id, kind: "Text", note: `${res.status === "simulated" ? "[Test mode, not sent] " : ""}${body}`, date: todayToronto(), createdAt: nowIso() });
      if (res.status === "sent") await store.update("contacts", c.id, { lastContactedAt: nowIso() });
    }
  }
  const parts = [r.sent && `${r.sent} sent`, r.simulated && `${r.simulated} logged in test mode (sending is off)`, r.skipped && `${r.skipped} skipped (no mobile number or no text consent)`, r.failed && `${r.failed} failed`].filter(Boolean);
  const over = people.length > 500 ? ` Only the first 500 were texted; run it again for the rest.` : "";
  return `Text: ${parts.join(", ") || "nothing to send"}.${over}`;
}

/** Saved filters ("Hot Barrie buyers") shown as chips on the Contacts page. */
export async function saveFilter(form: FormData) {
  const name = str(form, "name", 60);
  const query = str(form, "query", 2000);
  if (!name || !query) return;
  await getStore().insert("saved_filters", { id: newId(), name, query, createdAt: nowIso() });
  revalidatePath("/contacts");
}

export async function deleteFilter(form: FormData) {
  await getStore().remove("saved_filters", str(form, "id", 80));
  revalidatePath("/contacts");
}
