"use server";

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import type { AdditionalContact, BuyerInfo, SellerInfo } from "@/lib/types";

const str = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);
const num = (v: string) => {
  const n = Number(v.replace(/[$,\s]/g, "").replace(/k$/i, "000").replace(/m$/i, "000000"));
  return v && Number.isFinite(n) && n >= 0 ? n : undefined;
};
const clean = <T extends object>(o: T) => {
  const out = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== "")) as T;
  return Object.keys(out).length ? out : undefined;
};
const back = (id: string) => revalidatePath(`/contacts/${id}`);

export async function saveBuyerInfo(form: FormData) {
  const id = str(form, "contactId", 80);
  const pre = str(form, "preApproved");
  const info: BuyerInfo = {
    areas: str(form, "areas", 200) || undefined,
    propertyType: str(form, "propertyType", 80) || undefined,
    beds: str(form, "beds", 20) || undefined,
    baths: str(form, "baths", 20) || undefined,
    mustHaves: str(form, "mustHaves", 500) || undefined,
    preApproved: ["yes", "no", "in progress"].includes(pre) ? (pre as BuyerInfo["preApproved"]) : undefined,
    lender: str(form, "lender", 80) || undefined,
  };
  await getStore().update("contacts", id, { buyerInfo: clean(info) });
  back(id);
}

export async function saveSellerInfo(form: FormData) {
  const id = str(form, "contactId", 80);
  const info: SellerInfo = {
    address: str(form, "address", 200) || undefined,
    expectedPrice: num(str(form, "expectedPrice", 20)),
    timeline: str(form, "timeline", 80) || undefined,
    reason: str(form, "reason", 300) || undefined,
    mortgageWith: str(form, "mortgageWith", 80) || undefined,
  };
  await getStore().update("contacts", id, { sellerInfo: clean(info) });
  back(id);
}

export async function addAdditionalContact(form: FormData) {
  const store = getStore();
  const id = str(form, "contactId", 80);
  const c = await store.get("contacts", id);
  const name = str(form, "name", 120);
  if (!c || !name) return;
  const extra: AdditionalContact = clean({ name, relation: str(form, "relation", 60), phone: str(form, "phone", 40), email: str(form, "email", 200).toLowerCase() })!;
  await store.update("contacts", id, { additionalContacts: [...(c.additionalContacts ?? []), extra].slice(0, 20) });
  back(id);
}

export async function removeAdditionalContact(form: FormData) {
  const store = getStore();
  const id = str(form, "contactId", 80);
  const c = await store.get("contacts", id);
  if (!c) return;
  const i = Number(str(form, "index"));
  const list = (c.additionalContacts ?? []).filter((_, j) => j !== i);
  await store.update("contacts", id, { additionalContacts: list.length ? list : undefined });
  back(id);
}

export async function setCustomField(form: FormData) {
  const store = getStore();
  const id = str(form, "contactId", 80);
  const c = await store.get("contacts", id);
  const key = str(form, "key", 60);
  if (!c || !key) return;
  const fields = { ...(c.customFields ?? {}) };
  const value = str(form, "value", 500);
  if (value) fields[key] = value;
  else delete fields[key];
  await store.update("contacts", id, { customFields: Object.keys(fields).length ? fields : undefined });
  back(id);
}

export async function togglePin(form: FormData) {
  const store = getStore();
  const a = await store.get("activities", str(form, "id", 80));
  if (!a) return;
  await store.update("activities", a.id, { pinned: a.pinned ? undefined : true });
  back(a.contactId);
}

const MAX_FILE = 4 * 1024 * 1024;

export async function uploadContactFile(form: FormData) {
  const store = getStore();
  const id = str(form, "contactId", 80);
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return;
  if (file.size > MAX_FILE) throw new Error("Files up to 4 MB, please.");
  const safeName = file.name.replace(/[^\w.\- ]+/g, "_").slice(-120) || "file";
  const path = `${id}/${newId()}-${safeName}`;
  await store.putFile(path, new Uint8Array(await file.arrayBuffer()), file.type || "application/octet-stream");
  await store.insert("contact_files", { id: newId(), contactId: id, name: safeName, size: file.size, mime: file.type || "application/octet-stream", path, createdAt: nowIso() });
  back(id);
}

export async function deleteContactFile(form: FormData) {
  const store = getStore();
  const f = await store.get("contact_files", str(form, "id", 80));
  if (!f) return;
  await store.deleteFile(f.path).catch(() => undefined);
  await store.remove("contact_files", f.id);
  back(f.contactId);
}

const pct = (v: string) => {
  // Accepts "4.29", "4.29%", "-0.9", "prime - 0.90", "P-0.9"
  const t = v.replace(/%|prime|p\b/gi, "").replace(/\s+/g, "").replace(/−/g, "-");
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) && Math.abs(n) < 50 ? Math.round(n * 1000) / 1000 : undefined;
};
const day = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const oneOf = <T extends string>(v: string, opts: readonly T[]) => (opts.includes(v as T) ? (v as T) : undefined);

/** Saves the contact's current mortgage. Also keeps the older renewal/balance fields (used by Home values) in step. */
export async function saveMortgage(form: FormData) {
  const id = str(form, "contactId", 80);
  if (!id) return;
  const { estimateBalanceAtMaturity } = await import("@/lib/mortgage");
  const store = getStore();
  const s = await store.getSettings();
  const rateType = oneOf(str(form, "rateType"), ["fixed", "variable", "adjustable", "heloc"] as const);
  const m: import("@/lib/types").MortgageInfo = {
    lender: str(form, "lender", 80) || undefined,
    product: str(form, "product", 80) || undefined,
    rateType,
    rate: pct(str(form, "rate", 20)),
    primeOffset: rateType && rateType !== "fixed" ? pct(str(form, "primeOffset", 20)) : undefined,
    termYears: num(str(form, "termYears", 10)),
    startDate: day(str(form, "startDate", 10)),
    maturityDate: day(str(form, "maturityDate", 10)),
    balance: num(str(form, "balance", 20)),
    balanceDate: day(str(form, "balanceDate", 10)),
    amortizationYears: num(str(form, "amortizationYears", 10)),
    payment: num(str(form, "payment", 20)),
    paymentFrequency: oneOf(str(form, "paymentFrequency"), ["monthly", "semi-monthly", "bi-weekly", "accelerated bi-weekly", "weekly", "accelerated weekly"] as const),
    insurance: oneOf(str(form, "insurance"), ["insured", "insurable", "uninsured"] as const),
    occupancy: oneOf(str(form, "occupancy"), ["owner-occupied", "rental", "second home"] as const),
    propertyValue: num(str(form, "propertyValue", 20)),
    arrangedByLeo: form.get("arrangedByLeo") ? true : undefined,
    notes: str(form, "notes", 1000) || undefined,
  };
  if (m.balance && !m.balanceDate) m.balanceDate = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" });
  const entered = num(str(form, "balanceAtMaturity", 20));
  m.balanceAtMaturity = entered ?? estimateBalanceAtMaturity(m, s.primeRate);
  const info = clean(m);
  await store.update("contacts", id, {
    mortgage: info ? { ...info, updatedAt: nowIso() } : undefined,
    mortgageRenewal: m.maturityDate,
    mortgageBalance: m.balance,
  });
  back(id);
  revalidatePath("/contacts");
}

/** Lenders' prime rate, used for every variable-rate client's current rate. */
export async function savePrimeRate(form: FormData) {
  const p = pct(str(form, "primeRate", 10));
  await getStore().saveSettings({ primeRate: p });
  revalidatePath("/contacts", "layout");
}
