import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { toDrip, type AlCampaign } from "@/lib/import/agentlocator-campaigns";
import type { LeadKind } from "@/lib/types";

/** Copies AgentLocator e-campaigns into Street Match drips. Re-running updates drips with the same name. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { campaigns?: AlCampaign[] } | null;
  const list = Array.isArray(body?.campaigns) ? body.campaigns.filter((c) => c && typeof c.CampaignName === "string" && Array.isArray(c.CampaignNodes)) : [];
  if (!list.length) return Response.json({ error: "No campaigns in the request." }, { status: 400 });

  const store = getStore();
  const s = await store.getSettings();
  const [first, ...rest] = s.agentName.split(" ");
  const agent = { first, last: rest.join(" "), email: s.agentEmail, phone: s.agentMobile || s.agentPhone, website: "leofalkovsky.com" };

  const existing = await store.list("campaigns");
  const byName = new Map(existing.map((c) => [c.name.toLowerCase(), c]));
  const claimed = new Set<LeadKind>();
  // Auto-assigned AgentLocator campaigns first, oldest id first, so each lead kind goes to one drip.
  const ordered = [...list].sort((a, b) => Number(!!b.AutoAssignmentConfigurationId) - Number(!!a.AutoAssignmentConfigurationId) || a.CampaignId - b.CampaignId);
  const results: { name: string; steps: number; emails: number; texts: number; calls: number; startsFor?: LeadKind; updated: boolean }[] = [];

  for (const raw of ordered) {
    const d = toDrip(raw, agent);
    if (!d.steps.length) continue;
    let leadTypes: LeadKind[] | undefined;
    if (d.autoKind && !claimed.has(d.autoKind)) {
      claimed.add(d.autoKind);
      leadTypes = [d.autoKind];
    }
    const prev = byName.get(d.name.toLowerCase());
    if (prev) await store.update("campaigns", prev.id, { steps: d.steps, ...(leadTypes ? { leadTypes } : {}) });
    else await store.insert("campaigns", { id: newId(), name: d.name, steps: d.steps, leadTypes, createdAt: nowIso() });
    results.push({
      name: d.name,
      steps: d.steps.length,
      emails: d.steps.filter((x) => x.channel === "email").length,
      texts: d.steps.filter((x) => x.channel === "text").length,
      calls: d.steps.filter((x) => x.channel === "call").length,
      startsFor: leadTypes?.[0],
      updated: !!prev,
    });
  }
  // A lead kind now belongs to the imported drip only.
  if (claimed.size) {
    const names = new Set(results.filter((r) => r.startsFor).map((r) => r.name.toLowerCase()));
    for (const c of await store.list("campaigns")) {
      if (!names.has(c.name.toLowerCase()) && c.leadTypes?.some((k) => claimed.has(k))) await store.update("campaigns", c.id, { leadTypes: c.leadTypes.filter((k) => !claimed.has(k)) });
    }
  }
  revalidatePath("/campaigns");
  return Response.json({ imported: results.length, results });
}
