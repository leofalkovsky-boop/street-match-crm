import Link from "next/link";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { fmtDay, money, short } from "@/lib/dates";
import { currentValue, equity, fmtPct, history, pctChange, signals } from "@/lib/home-values";
import { Shell } from "@/components/Shell";

export default async function HomeValuesPage() {
  await connection();
  const store = getStore();
  const [contacts, listings, settings] = await Promise.all([store.list("contacts"), store.list("listings"), store.getSettings()]);
  const owners = contacts.filter((c) => c.address && c.addressType !== "work" && (["Past client", "Sphere"].includes(c.stage) || currentValue(c)));
  const rows = owners
    .map((c) => ({ c, s: signals(c, listings, settings.defaultRadiusMi) }))
    .sort((a, b) => b.s.filter((x) => x !== "Needs a value").length - a.s.filter((x) => x !== "Needs a value").length || a.c.name.localeCompare(b.c.name));
  const withValue = owners.filter((c) => currentValue(c));
  const reasons = rows.filter((r) => r.s.some((x) => x !== "Needs a value")).length;
  const renewals = owners.filter((c) => signals(c, [], 0).includes("Mortgage renews within 6 months")).length;

  return (
    <Shell active="/home-values" title="Home values" sub="Your past clients' homes, their equity, and reasons to call.">
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [String(reasons), "homeowners with a reason to call"],
          [String(renewals), "mortgages renewing in 6 months"],
          [`${withValue.length} / ${owners.length}`, "homes with a value on file"],
          [short(withValue.reduce((a, c) => a + equity(c), 0)), "estimated client equity"],
        ].map(([n, l]) => (
          <div key={l} className="rounded-2xl bg-soft p-4">
            <div className="font-serif text-4xl leading-none">{n}</div>
            <div className="mt-1 text-sm text-mut">{l}</div>
          </div>
        ))}
      </div>
      <p className="mb-4 max-w-3xl text-mut">
        Values are your own estimates from comparable sales. Once the MLS® feed is connected, the CRM will suggest a value from nearby sales for you to review before anything is sent.
      </p>
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[15px]">
            <thead>
              <tr className="text-left text-sm text-mut">
                {["Client", "Est. value", "Since purchase", "Equity", "Mortgage renews", "Reasons to reach out", ""].map((h) => (
                  <th key={h} className="border-b border-line px-2 py-2 font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ c, s }) => {
                const v = currentValue(c);
                const h = history(c);
                const last = h.length > 1 ? pctChange(v, h.at(-2)!.value) : null;
                const since = pctChange(v, c.purchasePrice);
                return (
                  <tr key={c.id} className="align-top">
                    <td className="border-b border-line px-2 py-2.5">
                      <Link href={`/contacts/${c.id}`} className="font-semibold text-acc">{c.name}</Link>
                      <div className="text-sm text-mut">{c.address}</div>
                    </td>
                    <td className="whitespace-nowrap border-b border-line px-2 py-2.5">
                      {v ? money(v) : <span className="text-mut">–</span>}
                      {last != null ? <span className={`ml-1 text-sm ${last >= 0 ? "text-ok" : "text-bad"}`}>{fmtPct(last)}</span> : null}
                    </td>
                    <td className={`border-b border-line px-2 py-2.5 ${since != null && since < 0 ? "text-bad" : "text-ok"}`}>{fmtPct(since)}</td>
                    <td className="whitespace-nowrap border-b border-line px-2 py-2.5">{v ? money(equity(c)) : ""}</td>
                    <td className="whitespace-nowrap border-b border-line px-2 py-2.5">{c.mortgageRenewal ? fmtDay(c.mortgageRenewal) + " " + c.mortgageRenewal.slice(0, 4) : ""}</td>
                    <td className="border-b border-line px-2 py-2.5">
                      {s.map((x) => <span key={x} className="pill mb-1 mr-1">{x}</span>)}
                      {c.lastValueUpdateSent ? <div className="text-sm text-mut">Last update sent {fmtDay(c.lastValueUpdateSent.slice(0, 10))}</div> : null}
                    </td>
                    <td className="whitespace-nowrap border-b border-line px-2 py-2.5">
                      <Link href={`/home-values/${c.id}`} className="btn !min-h-9 text-sm">{v ? "Update · report" : "Add value"}</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-line p-8 text-center">
          <h2 className="text-2xl">No homeowners yet</h2>
          <p className="mt-2 text-mut">Past clients and sphere contacts with a home address appear here.</p>
        </div>
      )}
    </Shell>
  );
}
