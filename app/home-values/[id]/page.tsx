import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { markValueUpdateSent, saveHomeValue } from "@/lib/actions";
import { fmtDay, money, todayToronto } from "@/lib/dates";
import { currentValue, equity, fmtPct, history, listingsNear, pctChange, signals, updateEmail } from "@/lib/home-values";
import { Shell } from "@/components/Shell";
import { evaluationUrl } from "@/lib/email/unsubscribe";

function Spark({ points }: { points: { date: string; value: number }[] }) {
  if (points.length < 2) return null;
  const vs = points.map((p) => p.value);
  const lo = Math.min(...vs);
  const hi = Math.max(...vs);
  const r = hi - lo || 1;
  const d = vs.map((v, i) => `${((i / (vs.length - 1)) * 300).toFixed(1)},${(64 - ((v - lo) / r) * 56).toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 300 70" preserveAspectRatio="none" className="block h-16 w-full" role="img" aria-label={`Value from ${money(vs[0])} to ${money(vs.at(-1))}`}>
      <polyline points={d} fill="none" stroke="var(--acc)" strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default async function HomeValuePage({ params }: PageProps<"/home-values/[id]">) {
  await connection();
  const { id } = await params;
  const store = getStore();
  const c = await store.get("contacts", id);
  if (!c) notFound();
  const [listings, s] = await Promise.all([store.list("listings"), store.getSettings()]);
  const v = currentValue(c);
  const h = history(c);
  const since = pctChange(v, c.purchasePrice);
  const near = listingsNear(c, listings, s.defaultRadiusMi).slice(0, 3);
  const body = v ? updateEmail(c, listings, s.defaultRadiusMi, s.agentName, s.brokerage, evaluationUrl(c.id)) : "";
  const subject = `Your home value update, ${c.name.split(" ")[0] || "there"}`;
  const field = (name: string, label: string, value?: string | number, type = "text") => (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      <input name={name} type={type} defaultValue={value ?? ""} inputMode={type === "text" ? "numeric" : undefined} className="field" />
    </label>
  );

  return (
    <Shell active="/home-values" title={c.address || c.name} sub={<Link href={`/contacts/${c.id}`} className="text-acc">{c.name}</Link>}>
      <div className="grid gap-10 lg:grid-cols-2">
        <section>
          <h2 className="text-lg">Update the numbers</h2>
          <form action={saveHomeValue} className="mt-3 grid gap-3">
            <input type="hidden" name="contactId" value={c.id} />
            <div className="grid gap-3 sm:grid-cols-2">
              {field("value", "Estimated value today ($)", "")}
              {field("date", "As of", todayToronto(), "date")}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {field("purchasePrice", "Purchase price ($)", c.purchasePrice)}
              {field("purchaseDate", "Purchase date", c.purchaseDate, "date")}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {field("mortgageBalance", "Mortgage balance ($, optional)", c.mortgageBalance)}
              {field("mortgageRenewal", "Mortgage renewal date (optional)", c.mortgageRenewal, "date")}
            </div>
            <button className="btn btn-pri justify-self-start">Save</button>
          </form>
          {h.length ? (
            <>
              <h3 className="mt-8 text-xl">Value history</h3>
              <ul className="mt-2 grid gap-1 text-[15px]">
                {[...h].reverse().map((x) => <li key={x.date}>{fmtDay(x.date)} {x.date.slice(0, 4)} · {money(x.value)}</li>)}
              </ul>
            </>
          ) : null}
          <div className="mt-6 flex flex-wrap gap-1">{signals(c, listings, s.defaultRadiusMi).map((x) => <span key={x} className="pill">{x}</span>)}</div>
        </section>

        <section>
          <h2 className="text-lg">What {c.name.split(" ")[0] || "they"} would see</h2>
          {v ? (
            <>
              <div className="mt-3 overflow-hidden rounded-md border border-line">
                <div className="bg-acc px-5 py-4 text-white">
                  <div className="text-sm opacity-85">{s.agentName} · Home report</div>
                  <div className="mt-1 text-xl font-semibold">{c.address}</div>
                </div>
                <div className="grid gap-4 p-5">
                  <div>
                    <div className="text-sm text-mut">Estimated value</div>
                    <div className="text-3xl font-semibold">{money(v)}</div>
                    {since != null ? <div className={since >= 0 ? "text-ok" : "text-bad"}>{fmtPct(since)} since you bought{c.purchaseDate ? ` in ${c.purchaseDate.slice(0, 4)}` : ""}</div> : null}
                  </div>
                  <Spark points={h} />
                  {c.mortgageBalance ? <div><div className="text-sm text-mut">Estimated equity</div><b className="text-xl">{money(equity(c))}</b></div> : null}
                  {near.length ? (
                    <div>
                      <div className="text-sm text-mut">Listed near you</div>
                      {near.map((x) => <div key={x.listing.id} className="flex justify-between border-t border-line py-2 text-[15px]"><span>{x.listing.address}<span className="block text-sm text-mut">{money(x.listing.price)}</span></span><span>{x.distanceMi.toFixed(1)} mi</span></div>)}
                    </div>
                  ) : null}
                  <p className="text-xs text-mut">An estimate from recent nearby sales, not an appraisal. {s.brokerage}.</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {c.email ? <a className="btn btn-pri" href={`mailto:${c.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}>Email this update</a> : <span className="text-mut">Add an email address to send this.</span>}
                <form action={markValueUpdateSent}>
                  <input type="hidden" name="contactId" value={c.id} />
                  <button className="btn">Mark as sent</button>
                </form>
              </div>
              <p className="mt-2 text-sm text-mut">Opens your email app with the update written. Sending from the CRM comes with the email designer.</p>
            </>
          ) : (
            <p className="mt-3 text-mut">Add an estimated value to preview the report.</p>
          )}
        </section>
      </div>
    </Shell>
  );
}
