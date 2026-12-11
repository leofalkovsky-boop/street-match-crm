import Link from "next/link";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { money, todayToronto } from "@/lib/dates";
import { Shell } from "@/components/Shell";
import { SafeForm } from "@/components/SafeForm";
import { OPP_LABELS, bestRates, findOpportunities, type OppKind } from "@/lib/opportunities";
import { addOpportunityTask, saveMarketRates } from "@/lib/opportunity-actions";

const ORDER: OppKind[] = ["renew-now", "rate-drop", "rate-hold", "variable-discount", "matured"];
const v = (n?: number) => (n === undefined ? "" : String(n));

export default async function OpportunitiesPage() {
  await connection();
  const store = getStore();
  const [settings, contacts, tasks] = await Promise.all([store.getSettings(), store.list("contacts"), store.list("tasks")]);
  const today = todayToronto();
  const m = settings.marketRates ?? {};
  const opps = findOpportunities(contacts, settings, today);
  const best = bestRates(m, settings.primeRate);
  const openTask = new Set(tasks.filter((t) => !t.done && t.title.startsWith("Mortgage opportunity")).map((t) => `${t.contactId}|${t.title}`));
  const withMortgage = contacts.filter((c) => c.mortgage && Object.keys(c.mortgage).some((k) => k !== "updatedAt"));
  const noRate = withMortgage.filter((c) => !c.mortgage?.rateType || (c.mortgage.rate === undefined && c.mortgage.primeOffset === undefined)).length;
  const input = "w-24 rounded border border-line bg-card px-2 py-2 text-sm";

  return (
    <Shell active="/opportunities" title="Opportunities" sub="Clients worth calling, based on your mortgage book and today's rates.">
      <section className="panel">
        <h2 className="panel-h">Today&apos;s rates</h2>
        <form action={saveMarketRates} className="flex flex-wrap items-end gap-3 p-4">
          <label className="grid gap-1 text-xs text-mut">Prime rate %<input name="primeRate" defaultValue={v(settings.primeRate)} inputMode="decimal" className={input} placeholder="4.45" /></label>
          <label className="grid gap-1 text-xs text-mut">Best 5-yr fixed %<input name="fixed5" defaultValue={v(m.fixed5)} inputMode="decimal" className={input} placeholder="3.99" /></label>
          <label className="grid gap-1 text-xs text-mut">Best 3-yr fixed %<input name="fixed3" defaultValue={v(m.fixed3)} inputMode="decimal" className={input} placeholder="3.89" /></label>
          <label className="grid gap-1 text-xs text-mut">5-yr variable: prime ±<input name="variableOffset" defaultValue={v(m.variableOffset)} inputMode="decimal" className={input} placeholder="-0.90" /></label>
          <label className="grid gap-1 text-xs text-mut">Flag if paying at least<span className="flex items-center gap-1 text-ink"><input name="gap" defaultValue={v(m.gap ?? 0.5)} inputMode="decimal" className={input} /> points more</span></label>
          <button className="btn btn-pri">Save and check my book</button>
        </form>
        <p className="px-4 pb-4 text-xs text-mut">
          {m.updatedAt ? `Last updated ${new Date(m.updatedAt).toLocaleString("en-CA", { timeZone: "America/Toronto", dateStyle: "medium", timeStyle: "short" })}. ` : "Enter today's rates to find clients paying too much. "}
          {best.best !== undefined && `Best rate today: ${best.best.toFixed(2)}%${best.variable !== undefined ? ` (variable works out to ${best.variable.toFixed(2)}%)` : ""}. `}
          When you save, you get a text (or email) listing who to call.
        </p>
      </section>

      {noRate > 0 && (
        <p className="mt-4 rounded border border-gold bg-gold-soft px-4 py-3 text-sm">
          {noRate} of {withMortgage.length} mortgage clients don&apos;t have a rate or rate type yet, so rate opportunities can&apos;t be found for them.{" "}
          <Link href="/mortgages?filter=missing" className="font-semibold underline">Fill them in</Link>
        </p>
      )}

      {ORDER.map((kind) => {
        const list = opps.filter((o) => o.kind === kind);
        if (!list.length) return null;
        const title = `Mortgage opportunity: ${OPP_LABELS[kind].title.toLowerCase()}`;
        return (
          <section key={kind} className="panel mt-4">
            <h2 className="panel-h">{OPP_LABELS[kind].title} · {list.length}</h2>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
              <p className="text-sm text-mut">{OPP_LABELS[kind].about}</p>
              <Link href={`/outreach?ids=${list.map((o) => o.contactId).join(",")}&goal=${kind === "renew-now" || kind === "rate-hold" ? "renewal" : "mortgage"}`} className="btn">💬 Check in with all {list.length}</Link>
            </div>
            <ul className="divide-y divide-line">
              {list.map((o) => (
                <li key={o.contactId + kind} className="flex flex-wrap items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <Link href={`/contacts/${o.contactId}`} className="font-semibold text-acc hover:underline">{o.name}</Link>
                    {o.saving ? <span className="pill ml-2">≈ {money(o.saving)}/mo</span> : null}
                    <p className="mt-0.5 text-sm">{o.detail}</p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2 text-sm">
                    {o.phone && <a href={`tel:${o.phone}`} className="btn">Call</a>}
                    {o.email && <a href={`mailto:${o.email}?subject=${encodeURIComponent("Your mortgage")}`} className="btn">Email</a>}
                    {openTask.has(`${o.contactId}|${title}`) ? (
                      <span className="text-xs text-mut">On Today ✓</span>
                    ) : (
                      <SafeForm action={addOpportunityTask} okText="✓ On Today">
                        <input type="hidden" name="contactId" value={o.contactId} />
                        <input type="hidden" name="kind" value={kind} />
                        <input type="hidden" name="detail" value={o.detail} />
                        <button className="btn btn-pri">Add to Today</button>
                      </SafeForm>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      {!opps.length && <p className="mt-6 text-sm text-mut">No opportunities right now. Enter today&apos;s rates above, and fill in clients&apos; rates and maturity dates on their Mortgage panel.</p>}
    </Shell>
  );
}
