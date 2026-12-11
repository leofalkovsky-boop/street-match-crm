import { z } from "zod";
import { getStore } from "@/lib/db";
import { nowIso } from "@/lib/db/store";
import { nameKey } from "@/lib/duplicates";
import type { Contact, MortgageInfo } from "@/lib/types";

/**
 * Bulk mortgage import (protected by proxy.ts): rows from Leo's renewal list, matched to contacts by email,
 * then phone, then name. A contact's mortgage is only set if it has none yet, or the one on file came from
 * an earlier import and is older; anything Leo typed in by hand is never replaced. Nobody is messaged.
 */
const Row = z.object({
  name: z.string().max(160),
  email: z.string().max(200).optional(),
  phone: z.string().max(40).optional(),
  mortgage: z.object({
    lender: z.string().max(80).optional(),
    product: z.string().max(80).optional(),
    rateType: z.enum(["fixed", "variable", "adjustable", "heloc"]).optional(),
    termYears: z.number().optional(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    maturityDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    balance: z.number().optional(),
    balanceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    arrangedByLeo: z.boolean().optional(),
    notes: z.string().max(1000).optional(),
  }),
});
const Body = z.object({ rows: z.array(Row).min(1).max(500), dryRun: z.boolean().optional() });

const digits = (p?: string) => (p ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
const IMPORTED = "[Imported from renewal list]";

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid rows: " + parsed.error.issues[0]?.message }, { status: 400 });
  const store = getStore();
  const contacts = await store.list("contacts");
  const byEmail = new Map<string, Contact>();
  const byPhone = new Map<string, Contact>();
  const byName = new Map<string, Contact[]>();
  for (const c of contacts) {
    if (c.email) byEmail.set(c.email.toLowerCase(), c);
    for (const p of [c.phone, c.homePhone, c.workPhone]) if (digits(p).length >= 10) byPhone.set(digits(p), c);
    const k = nameKey(c.name);
    if (k) byName.set(k, [...(byName.get(k) ?? []), c]);
  }

  const results: { name: string; status: string; contact?: string }[] = [];
  let updated = 0;
  for (const r of parsed.data.rows) {
    let c = (r.email && byEmail.get(r.email.toLowerCase())) || (digits(r.phone).length >= 10 ? byPhone.get(digits(r.phone)) : undefined);
    if (!c) {
      const same = byName.get(nameKey(r.name)) ?? [];
      if (same.length === 1) c = same[0];
    }
    if (!c) {
      results.push({ name: r.name, status: "no matching contact" });
      continue;
    }
    const cur = c.mortgage;
    const curImported = !cur || !Object.keys(cur).some((k) => k !== "updatedAt") || (cur.notes ?? "").includes(IMPORTED);
    if (!curImported) {
      results.push({ name: r.name, status: "kept the mortgage entered by hand", contact: c.name });
      continue;
    }
    if (cur?.startDate && r.mortgage.startDate && cur.startDate > r.mortgage.startDate) {
      results.push({ name: r.name, status: "kept a newer imported mortgage", contact: c.name });
      continue;
    }
    const m: MortgageInfo = { ...r.mortgage, notes: [IMPORTED, r.mortgage.notes].filter(Boolean).join(" "), updatedAt: nowIso() };
    if (!parsed.data.dryRun) {
      c = await store.update("contacts", c.id, { mortgage: m, mortgageRenewal: m.maturityDate ?? c.mortgageRenewal, mortgageBalance: m.balance ?? c.mortgageBalance });
      for (const map of [byEmail, byPhone]) for (const [k, v] of map) if (v.id === c.id) map.set(k, c);
    }
    updated++;
    results.push({ name: r.name, status: parsed.data.dryRun ? "would update" : "updated", contact: c.name });
  }
  return Response.json({ updated, results });
}
