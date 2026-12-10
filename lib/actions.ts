"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { geocode } from "@/lib/geo";
import { todayToronto } from "@/lib/dates";
import {
  ACTIVITY_KINDS,
  CALL_OUTCOMES,
  DEAL_DOCS,
  DEAL_STAGES,
  DOC_STATUSES,
  MORTGAGE_STATUSES,
  TASK_KINDS,
  LEAD_KINDS,
  type LeadKind,
  type Contact,
  type ContactStage,
  type Deal,
  type DealStage,
  type TaskKind,
} from "@/lib/types";

const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);
const ymd = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const num = (v: string) => {
  const n = Number(v.replace(/[$,\s]/g, "").replace(/k$/i, "000").replace(/m$/i, "000000"));
  return v && Number.isFinite(n) && n >= 0 ? n : undefined;
};
/** "Investor, Barrie; past client" → ["Investor", "Barrie", "past client"] */
function parseTagList(v: string) {
  const tags = [...new Set(v.split(/[,;]/).map((t) => t.trim().slice(0, 40)).filter(Boolean))].slice(0, 30);
  return tags.length ? tags : undefined;
}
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
    weddingAnniversary: ymd(str(form, "weddingAnniversary")),
    priority: ["1", "2", "3"].includes(str(form, "priority")) ? (Number(str(form, "priority")) as 1 | 2 | 3) : undefined,
    leadType: str(form, "leadType", 60) || undefined,
    city: str(form, "city", 80) || undefined,
    priceMin: num(str(form, "priceMin", 20)),
    priceMax: num(str(form, "priceMax", 20)),
    timeline: str(form, "timeline", 80) || undefined,
    refSource: str(form, "refSource", 80) || undefined,
    ownsOrRents: str(form, "ownsOrRents") === "owns" ? "owns" : str(form, "ownsOrRents") === "rents" ? "rents" : undefined,
    houseToSell: str(form, "houseToSell") === "yes" ? "yes" : str(form, "houseToSell") === "no" ? "no" : undefined,
    homePhone: str(form, "homePhone", 40) || undefined,
    workPhone: str(form, "workPhone", 40) || undefined,
  };
  if (form.has("tags")) fields.tags = parseTagList(str(form, "tags", 1000));
  const consent = (k: string) => (["express", "implied", "none"].includes(str(form, k)) ? (str(form, k) as "express" | "implied" | "none") : undefined);

  const existing = id ? await store.get("contacts", id) : null;
  for (const k of ["consentEmail", "consentSms"] as const) {
    const v = consent(k);
    if (v && v !== existing?.[k]) {
      fields[k] = v;
      fields.consentSource = "Recorded by Leo";
      fields.consentDate = nowIso();
      // Turning consent back on is Leo's call; clear an old unsubscribe only if he marks express consent.
      if (v === "express" && existing?.unsubscribedAt) fields.unsubscribedAt = undefined;
    }
  }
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
      // Added by hand: no consent unless Leo records it.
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
  await deleteContactData(str(form, "id", 80));
  refresh();
  redirect("/contacts");
}

/** PIPEDA: removes the contact and everything linked to them, including stored files. */
export async function deleteContactData(id: string) {
  const store = getStore();
  for (const f of await store.list("contact_files", { contactId: id })) {
    await store.deleteFile(f.path).catch(() => undefined);
    await store.remove("contact_files", f.id);
  }
  for (const t of await store.list("tasks", { contactId: id })) await store.remove("tasks", t.id);
  for (const a of await store.list("activities", { contactId: id })) await store.remove("activities", a.id);
  for (const d of await store.list("deals", { contactId: id })) await store.remove("deals", d.id);
  for (const m of await store.list("street_matches", { contactId: id })) await store.remove("street_matches", m.id);
  for (const c of await store.list("conversations", { contactId: id })) {
    for (const m of await store.list("messages", { conversationId: c.id })) await store.remove("messages", m.id);
    await store.remove("conversations", c.id);
  }
  await store.remove("contacts", id);
}

/* ---------- Activity ---------- */

export async function logActivity(form: FormData) {
  const store = getStore();
  const contactId = str(form, "contactId", 80);
  const kind = (ACTIVITY_KINDS as readonly string[]).includes(str(form, "kind")) ? (str(form, "kind") as (typeof ACTIVITY_KINDS)[number]) : "Note";
  const outcome = (CALL_OUTCOMES as readonly string[]).includes(str(form, "outcome")) ? (str(form, "outcome") as (typeof CALL_OUTCOMES)[number]) : undefined;
  const note = str(form, "note", 4000) || (kind === "Call" && outcome ? outcome : "");
  if (!contactId || !note) return;
  const date = ymd(str(form, "date")) ?? todayToronto();
  await store.insert("activities", {
    id: newId(),
    contactId,
    kind,
    note,
    outcome: kind === "Call" ? outcome : undefined,
    pinned: form.get("pinned") ? true : undefined,
    date,
    createdAt: nowIso(),
  });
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

/* ---------- Home values ---------- */

export async function saveHomeValue(form: FormData) {
  const store = getStore();
  const c = await store.get("contacts", str(form, "contactId", 80));
  if (!c) return;
  const value = Number(str(form, "value").replace(/[^\d.]/g, ""));
  const date = ymd(str(form, "date")) ?? todayToronto();
  const num = (k: string) => {
    const n = Number(str(form, k).replace(/[^\d.]/g, ""));
    return n > 0 ? n : undefined;
  };
  const historyNext = [...(c.valueHistory ?? []).filter((h) => h.date !== date)];
  if (value > 0) historyNext.push({ date, value });
  await store.update("contacts", c.id, {
    valueHistory: historyNext.sort((a, b) => a.date.localeCompare(b.date)),
    purchasePrice: num("purchasePrice"),
    purchaseDate: ymd(str(form, "purchaseDate")),
    mortgageBalance: num("mortgageBalance"),
    mortgageRenewal: ymd(str(form, "mortgageRenewal")),
  });
  refresh();
}

export async function markValueUpdateSent(form: FormData) {
  const store = getStore();
  const id = str(form, "contactId", 80);
  const c = await store.get("contacts", id);
  if (!c) return;
  await store.update("contacts", id, { lastValueUpdateSent: nowIso(), lastContactedAt: nowIso() });
  await store.insert("activities", { id: newId(), contactId: id, kind: "Email", note: "Sent home value update", date: todayToronto(), createdAt: nowIso() });
  refresh();
}

/* ---------- Campaigns ---------- */

export async function saveCampaign(form: FormData) {
  const store = getStore();
  const id = str(form, "id", 80);
  const name = str(form, "name", 120);
  if (!name) throw new Error("Name the campaign");
  const days = form.getAll("day").map((v) => Math.max(0, Math.min(3650, Math.round(Number(v) || 0))));
  const channels = form.getAll("channel").map(String);
  const subjects = form.getAll("subject").map((v) => String(v).slice(0, 200));
  const bodies = form.getAll("body").map((v) => String(v).slice(0, 5000));
  const autos = form.getAll("auto").map(String);
  const steps = days
    .map((day, i) => ({
      day,
      channel: (["email", "text", "call"].includes(channels[i]) ? channels[i] : "email") as "email" | "text" | "call",
      subject: subjects[i] ?? "",
      body: bodies[i] ?? "",
      auto: autos[i] === "1" && channels[i] !== "call",
    }))
    .filter((s) => s.body.trim() || s.subject.trim())
    .sort((a, b) => a.day - b.day);
  const leadTypes = form.getAll("leadTypes").map(String).filter((k): k is LeadKind => (LEAD_KINDS as readonly string[]).includes(k));
  if (leadTypes.length) {
    // Only one drip starts automatically per kind of lead.
    for (const other of await store.list("campaigns")) {
      if (other.id !== id && other.leadTypes?.some((k) => leadTypes.includes(k))) await store.update("campaigns", other.id, { leadTypes: other.leadTypes.filter((k) => !leadTypes.includes(k)) });
    }
  }
  if (id) await store.update("campaigns", id, { name, steps, leadTypes });
  else await store.insert("campaigns", { id: newId(), name, steps, leadTypes, createdAt: nowIso() });
  refresh();
  redirect("/campaigns");
}

export async function addStarterCampaign(form: FormData) {
  const { STARTERS } = await import("@/lib/campaigns");
  const s = STARTERS[Number(str(form, "index"))];
  if (!s) return;
  await addStarter(s);
  refresh();
}

async function addStarter(s: (typeof import("@/lib/campaigns"))["STARTERS"][number]) {
  const store = getStore();
  const all = await store.list("campaigns");
  if (all.some((c) => c.name === s.name)) return;
  // A starter only auto-starts for a kind of lead if no other drip already does.
  const taken = new Set(all.flatMap((c) => c.leadTypes ?? []));
  const leadTypes = (s.leadTypes ?? []).filter((k) => !taken.has(k));
  await store.insert("campaigns", { id: newId(), name: s.name, steps: s.steps.map((x) => ({ ...x })), leadTypes, createdAt: nowIso() });
}

/** Add every ready-made drip that isn't there yet. */
export async function addAllStarters() {
  const { STARTERS } = await import("@/lib/campaigns");
  for (const s of STARTERS) await addStarter(s);
  refresh();
}

/** Start a drip for every lead of its kind who isn't on one (and hasn't unsubscribed). */
export async function enrollByKind(form: FormData) {
  const store = getStore();
  const camp = await store.get("campaigns", str(form, "campaignId", 80));
  const kind = str(form, "kind", 20);
  if (!camp || !(LEAD_KINDS as readonly string[]).includes(kind)) return;
  const { leadKind } = await import("@/lib/drip-rules");
  const { enrollInCampaign } = await import("@/lib/drips");
  const ids = (await store.list("contacts")).filter((c) => !c.campaignId && !c.unsubscribedAt && c.stage === "New lead" && leadKind(c.leadType, c.stage) === kind).map((c) => c.id);
  await enrollInCampaign(ids, camp.id);
  refresh();
}

export async function deleteCampaign(form: FormData) {
  const store = getStore();
  const id = str(form, "id", 80);
  for (const c of await store.list("contacts", { campaignId: id })) await stopCampaignFor(c.id);
  await store.remove("campaigns", id);
  refresh();
  redirect("/campaigns");
}

async function stopCampaignFor(contactId: string) {
  const { stopDrip } = await import("@/lib/drips");
  await stopDrip(contactId);
}

export async function enrollContacts(form: FormData) {
  const { enrollInCampaign } = await import("@/lib/drips");
  await enrollInCampaign(form.getAll("contactId").map(String).slice(0, 500), str(form, "campaignId", 80));
  refresh();
  const back = str(form, "back", 200);
  if (back.startsWith("/")) redirect(back);
}

export async function stopCampaign(form: FormData) {
  await stopCampaignFor(str(form, "contactId", 80));
  refresh();
}

/* ---------- Designed emails ---------- */

export async function createEmailFromTemplate(form: FormData) {
  const { TEMPLATES } = await import("@/lib/email/templates");
  const t = TEMPLATES.find((x) => x.key === str(form, "template")) ?? TEMPLATES.at(-1)!;
  const d = t.make();
  const id = newId();
  await getStore().insert("email_designs", { id, ...d, createdAt: nowIso(), updatedAt: nowIso() });
  refresh();
  redirect(`/emails/${id}`);
}

export async function saveEmailDesign(id: string, design: { name: string; subject: string; preheader: string; blocks: unknown[] }) {
  const { EmailDesignInput } = await import("@/lib/email/schema");
  const parsed = EmailDesignInput.safeParse(design);
  if (!parsed.success) return { error: "Some blocks are invalid: " + parsed.error.issues[0]?.message };
  await getStore().update("email_designs", id, { ...parsed.data, updatedAt: nowIso() });
  refresh();
  return { ok: true };
}

export async function duplicateEmailDesign(form: FormData) {
  const store = getStore();
  const d = await store.get("email_designs", str(form, "id", 80));
  if (!d) return;
  const id = newId();
  await store.insert("email_designs", { ...d, id, name: `${d.name} (copy)`, createdAt: nowIso(), updatedAt: nowIso() });
  refresh();
  redirect(`/emails/${id}`);
}

export async function deleteEmailDesign(form: FormData) {
  await getStore().remove("email_designs", str(form, "id", 80));
  refresh();
  redirect("/emails");
}

export async function sendEmailTest(id: string) {
  const d = await getStore().get("email_designs", id);
  if (!d) return { error: "Not found" };
  const { sendTest } = await import("@/lib/email/send");
  const r = await sendTest(d);
  return { status: r.status };
}

export async function sendEmailToContacts(id: string, contactIds: string[]) {
  const d = await getStore().get("email_designs", id);
  if (!d) return { error: "Not found" };
  const { sendToContacts } = await import("@/lib/email/send");
  const r = await sendToContacts(d, contactIds.slice(0, 2000));
  refresh();
  return r;
}

export async function writeEmailForMe(brief: string) {
  const s = await getStore().getSettings();
  const { draftEmail } = await import("@/lib/email/ai");
  try {
    return { draft: await draftEmail(brief, s.agentName, s.brokerage) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function saveEmailSettings(form: FormData) {
  const color = (v: string, d: string) => (/^#[0-9a-f]{6}$/i.test(v) ? v : d);
  const url = (v: string) => (/^https:\/\//.test(v) ? v : undefined);
  await getStore().saveSettings({
    brandColor: color(str(form, "brandColor"), "#0B1B33"),
    accentColor: color(str(form, "accentColor"), "#B08D3C"),
    logoUrl: url(str(form, "logoUrl", 500)),
    headshotUrl: url(str(form, "headshotUrl", 500)),
    agentTitle: str(form, "agentTitle", 80) || "REALTOR® & Mortgage Broker",
    agentPhone: str(form, "agentPhone", 40) || undefined,
    mailingAddress: str(form, "mailingAddress", 200) || undefined,
  });
  refresh();
}

/** Change a contact's stage straight from the leads list. */
export async function setContactStage(id: string, stage: string) {
  const stages = ["New lead", "Active buyer", "Active seller", "Past client", "Sphere"];
  if (!stages.includes(stage)) return;
  await getStore().update("contacts", id, { stage: stage as ContactStage });
  revalidatePath("/contacts");
}
