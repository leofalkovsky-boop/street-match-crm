"use server";

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { todayToronto } from "@/lib/dates";
import { alertLeo } from "@/lib/channels";
import { OPP_LABELS, findOpportunities, summary, type MarketRates, type OppKind } from "@/lib/opportunities";

const num = (f: FormData, k: string, min: number, max: number) => {
  const raw = String(f.get(k) ?? "").replace(/[%\s]/g, "").replace("−", "-");
  if (raw === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 100) / 100 : undefined;
};

/** Save today's rates, then text/email Leo a summary of who to call. */
export async function saveMarketRates(form: FormData) {
  const store = getStore();
  const before = await store.getSettings();
  const marketRates: MarketRates = {
    fixed5: num(form, "fixed5", 0, 20),
    fixed3: num(form, "fixed3", 0, 20),
    variableOffset: num(form, "variableOffset", -5, 5),
    gap: num(form, "gap", 0.05, 5) ?? 0.5,
    updatedAt: nowIso(),
  };
  const primeRate = num(form, "primeRate", 0, 25) ?? before.primeRate;
  await store.saveSettings({ marketRates, primeRate });
  const opps = findOpportunities(await store.list("contacts"), { primeRate, marketRates }, todayToronto());
  const text = summary(opps);
  if (text) await alertLeo({ ...before, primeRate, marketRates }, `Rates updated. ${text}${process.env.APP_URL ? ` ${process.env.APP_URL}/opportunities` : ""}`);
  revalidatePath("/opportunities");
  revalidatePath("/");
}

/** Put a call on Today for this opportunity (once). */
export async function addOpportunityTask(form: FormData) {
  const contactId = String(form.get("contactId") ?? "");
  const kind = String(form.get("kind") ?? "") as OppKind;
  const detail = String(form.get("detail") ?? "").slice(0, 600);
  if (!contactId || !(kind in OPP_LABELS)) return;
  const store = getStore();
  const title = `Mortgage opportunity: ${OPP_LABELS[kind].title.toLowerCase()}`;
  const existing = await store.list("tasks", { contactId });
  if (existing.some((t) => !t.done && t.title === title)) return;
  await store.insert("tasks", { id: newId(), contactId, kind: "Call", title, notes: detail, due: todayToronto(), done: false, createdAt: nowIso() });
  revalidatePath("/opportunities");
  revalidatePath("/");
}
