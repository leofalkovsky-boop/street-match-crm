"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { geocode } from "@/lib/geo";
import { todayToronto } from "@/lib/dates";
import {
  ACTIVITY_KINDS,
  DEAL_DOCS,
  DEAL_STAGES,
  DOC_STATUSES,
  MORTGAGE_STATUSES,
  TASK_KINDS,
  type Contact,
  type ContactStage,
  type Deal,
  type DealStage,
  type TaskKind,
} from "@/lib/types";

const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);
const ymd = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const CONTACT_STAGES: ContactStage[] = ["New lead", "Active buyer", "Active seller", "Past client", "Sphere"];

function refresh() {
  revalidatePath("/", "layout");
}

/* ---------- Contacts ---------- */

export async function saveContact(form: FormData) {
  const store = getStore();
  const id = str(form, "id", 80);
  const name = str(form, "name", 160);
  if (!name) throw new Error("Name is required");
  const address = str(form, "address", 300) || undefined;
  const postal = str(form, "postal", 10).toUpperCase() || undefined;
  const stage = (CONTACT_STAGES.includes(str(form, "stage") as ContactStage) ? str(form, "stage") : "Sphere") as ContactStage;
  const fields: Partial<Contact> = {
    name,
    phone: str(form, "phone", 40) || undefined,
    email: str(form, "email", 200).toLowerCase() || undefined,
    address,
    postal,
    addressType: "home",
    stage,
    source: str(form, "source", 60) || "Added by Leo",
    company: str(form, "company", 160) || undefined,
    birthday: ymd(str(form, "birthday")),
    notes: str(form, "notes", 4000) || undefined,
  };

  const existing = id ? await store.get("contacts", id) : null;
  if (!existing || existing.address !== address || existing.postal !== postal) {
    const g = address || postal ? await geocode(address, postal) : null;
    Object.assign(fields, { lat: g?.lat, lng: g?.lng, geoQuality: g?.quality });
  }
  let saved: Contact;
  if (existing) {
    saved = await store.update("contacts", existing.id, fields);
  } else {
    saved = await store.insert("contacts", {
      id: newId(),
      score: "unknown",
      qualification: {},
      // Added by hand: no automatic messages until they opt in.
      consentEmail: "none",
      consentSms: "none",
      createdAt: nowIso(),
      ...fields,
    } as Contact);
  }
  refresh();
  redirect(`/contacts/${saved.id}`);
}

export async function deleteContact(form: FormData) {
  const store = getStore();
  const id = str(form, "id", 80);
  for (const t of await store.list("tasks", { contactId: id })) await store.remove("tasks", t.id);
  for (const a of await store.list("activities", { contactId: id })) await store.remove("activities", a.id);
  for (const d of await store.list("deals", { contactId: id })) await store.remove("deals", d.id);
  for (const m of await store.list("street_matches", { contactId: id })) await store.remove("street_matches", m.id);
  for (const c of await store.list("conversations", { contactId: id })) {
    for (const m of await store.list("messages", { conversationId: c.id })) await store.remove("messages", m.id);
    await store.remove("conversations", c.id);
  }
  await store.remove("contacts", id);
  refresh();
  redirect("/contacts");
}

/* ---------- Activity ---------- */

export async function logActivity(form: FormData) {
  const store = getStore();
  const contactId = str(form, "contactId", 80);
  const kind = (ACTIVITY_KINDS as readonly string[]).includes(str(form, "kind")) ? (str(form, "kind") as (typeof ACTIVITY_KINDS)[number]) : "Note";
  const note = str(form, "note", 4000);
  if (!contactId || !note) return;
  const date = ymd(str(form, "date")) ?? todayToronto();
  await store.insert("activities", { id: newId(), contactId, kind, note, date, createdAt: nowIso() });
  if (kind !== "Note") await store.update("contacts", contactId, { lastContactedAt: nowIso() });

  const followUp = ymd(str(form, "followUp"));
  if (followUp) {
    const c = await store.get("contacts", contactId);
    await store.insert("tasks", {
      id: newId(),
      contactId,
      title: `Follow up with ${(c?.name ?? "").split(" ")[0] || "contact"}`,
      kind: "Follow-up",
      due: followUp,
      done: false,
      createdAt: nowIso(),
    });
  }
  refresh();
}

/* ---------- Tasks ---------- */

export async function saveTask(form: FormData) {
  const store = getStore();
  const id = str(form, "id", 80);
  const title = str(form, "title", 200);
  if (!title) return;
  const kind = (TASK_KINDS as readonly string[]).includes(str(form, "kind")) ? (str(form, "kind") as TaskKind) : "Follow-up";
  const time = /^\d{2}:\d{2}$/.test(str(form, "time")) ? str(form, "time") : undefined;
  const fields = {
    title,
    kind,
    due: ymd(str(form, "due")),
    time,
    contactId: str(form, "contactId", 80) || undefined,
    dealId: str(form, "dealId", 80) || undefined,
    notes: str(form, "notes", 2000) || undefined,
  };
  if (id) await store.update("tasks", id, fields);
  else await store.insert("tasks", { id: newId(), ...fields, done: false, createdAt: nowIso() });
  refresh();
}

export async function toggleTask(form: FormData) {
  const store = getStore();
  const t = await store.get("tasks", str(form, "id", 80));
  if (!t) return;
  await store.update("tasks", t.id, { done: !t.done, doneAt: t.done ? undefined : todayToronto() });
  if (!t.done && t.contactId && ["Call", "Email", "Text", "Showing", "Meeting"].includes(t.kind)) {
    await store.update("contacts", t.contactId, { lastContactedAt: nowIso() });
  }
  refresh();
}

export async function deleteTask(form: FormData) {
  await getStore().remove("tasks", str(form, "id", 80));
  refresh();
}

/* ---------- Deals ---------- */

export async function saveDeal(form: FormData) {
  const store = getStore();
  const id = str(form, "id", 80);
  const contactId = str(form, "contactId", 80);
  if (!contactId) throw new Error("Choose the client");
  const side = str(form, "side") === "Seller" ? "Seller" : "Buyer";
  const stageIn = str(form, "stage");
  const stage = ([...DEAL_STAGES, "Lost"] as string[]).includes(stageIn) ? (stageIn as DealStage) : "Lead";
  const docs: Deal["docs"] = {};
  for (const name of DEAL_DOCS[side]) {
    const v = str(form, `doc:${name}`);
    docs[name] = (DOC_STATUSES as readonly string[]).includes(v) ? (v as Deal["docs"][string]) : "Not started";
  }
  const mortgageIn = str(form, "mortgage");
  const existing = id ? await store.get("deals", id) : null;
  const fields: Partial<Deal> = {
    contactId,
    side,
    address: str(form, "address", 300) || undefined,
    price: Number(str(form, "price").replace(/[^\d.]/g, "")) || undefined,
    commissionPct: Math.min(10, Math.max(0, Number(str(form, "commissionPct")) || 0)),
    stage,
    closeDate: ymd(str(form, "closeDate")),
    docs,
    mortgage: (MORTGAGE_STATUSES as readonly string[]).includes(mortgageIn) ? (mortgageIn as Deal["mortgage"]) : "Not discussed",
    notes: str(form, "notes", 4000) || undefined,
    closedAt: stage === "Closed" ? (existing?.closedAt ?? nowIso()) : undefined,
  };
  const saved = existing
    ? await store.update("deals", existing.id, fields)
    : await store.insert("deals", { id: newId(), createdAt: nowIso(), ...fields } as Deal);

  // Moving a contact's deal forward also updates their stage.
  const c = await store.get("contacts", contactId);
  if (c && ["New lead", "Sphere"].includes(c.stage) && stage !== "Lost" && stage !== "Lead") {
    await store.update("contacts", contactId, { stage: side === "Buyer" ? "Active buyer" : "Active seller" });
  }
  if (c && stage === "Closed") await store.update("contacts", contactId, { stage: "Past client" });
  refresh();
  redirect(str(form, "back", 200).startsWith("/") ? str(form, "back", 200) : `/pipeline/${saved.id}`);
}

export async function moveDeal(id: string, stage: DealStage) {
  const store = getStore();
  const d = await store.get("deals", id);
  if (!d || !([...DEAL_STAGES, "Lost"] as string[]).includes(stage)) return;
  await store.update("deals", id, { stage, closedAt: stage === "Closed" ? (d.closedAt ?? nowIso()) : undefined });
  if (stage === "Closed") await store.update("contacts", d.contactId, { stage: "Past client" });
  refresh();
}

export async function deleteDeal(form: FormData) {
  await getStore().remove("deals", str(form, "id", 80));
  refresh();
  redirect("/pipeline");
}
