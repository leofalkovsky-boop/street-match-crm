import Link from "next/link";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { money, todayToronto } from "@/lib/dates";
import { Shell } from "@/components/Shell";
import { BOOK_FILTERS, BOOK_SORTS, buildBook, type BookQuery, type BookSort } from "@/lib/mortgage-book";

const fullDate = (ymd: string) => new Date(ymd + "T12:00:00Z").toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

function months(n?: number) {
  if (n === undefined) return "";
  if (n < 0) return `${-n} mo ago`;
  if (n === 0) return "this month";
  return n < 24 ? `in ${n} mo` : `in ${Math.round(n / 12)} yrs`;
}

function Tile({ label, value, href, tone }: { label: string; value: string | number; href?: string; tone?: string }) {
  const body = (
    <>
      <div className={`text-2xl font-semibold tabular-nums ${tone ?? ""}`}>{value}</div>
      <div className="mt-0.5 text-xs uppercase tracking-wide text-mut">{label}</div>
    </>
  );
  return href ? (
    <Link href={href} className="card block p-4 hover:border-gold">{body}</Link>
  ) : (
    <div className="card p-4">{body}</div>
  );
}


export default async function MortgagesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection();
  const sp = await searchParams;
  const query: BookQuery = { filter: one(sp.filter), q: one(sp.q), sort: one(sp.sort), dir: one(sp.dir) };
  const store = getStore();
  const [settings, contacts] = await Promise.all([store.getSettings(), store.list("contacts")]);
  const today = todayToronto();
  const book = buildBook(contacts, query, today, settings.primeRate);
  const s = book.summary;

  const qs = (over: Partial<BookQuery>) => {
    const p = new URLSearchParams();
    const merged = { ...query, ...over };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const str = p.toString();
    return str ? `?${str}` : "";
  };
  const sortLink = (key: BookSort) => qs({ sort: key, dir: book.sort === key && book.dir === "asc" ? "desc" : "asc" });
  const arrow = (key: BookSort) => (book.sort === key ? (book.dir === "asc" ? " ▲" : " ▼") : "");
  const exportHref = `/api/mortgages/export${qs({})}`;
  const maxQ = Math.max(1, ...book.quarters.map((q) => q[1]));

  return (
    <Shell active="/mortgages" title="Mortgage book" sub={`Prime rate on file: ${settings.primeRate !== undefined ? `${settings.primeRate.toFixed(2)}%` : "not set (set it on any client's Mortgage panel)"}`}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Tile label="Mortgage clients" value={s.clients} href="/mortgages" />
        <Tile label="Maturing in 6 months" value={s.renew6} href="/mortgages?filter=renew-6" tone={s.renew6 ? "text-gold-ink" : ""} />
        <Tile label="Maturing in 12 months" value={s.renew12} href="/mortgages?filter=renew-12" />
        <Tile label="Maturity passed" value={s.passed} href="/mortgages?filter=renew-past" />
        <Tile label="Fixed · Variable" value={`${s.fixed} · ${s.variable}`} href="/mortgages?filter=fixed" />
        <Tile label="Need rate details" value={s.missingRate} href="/mortgages?filter=missing" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section className="panel">
          <h2 className="panel-h">Upcoming maturities by quarter</h2>
          <div className="grid gap-1.5 p-4">
            {book.quarters.map(([label, n]) => (
              <div key={label} className="grid grid-cols-[5rem_minmax(0,1fr)_2rem] items-center gap-3 text-sm">
                <span>{label}</span>
                <div className="h-3 rounded-full bg-gold" style={{ width: n ? `${(n / maxQ) * 100}%` : "2px", opacity: n ? 1 : 0.3 }} />
                <span className="text-right tabular-nums">{n}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="panel">
          <h2 className="panel-h">By lender</h2>
          <ul className="max-h-56 overflow-y-auto p-4 text-sm">
            {book.lenders.length ? (
              book.lenders.map(([l, n]) => (
                <li key={l} className="flex justify-between gap-3 border-b border-line py-1 last:border-0">
                  <Link href={`/mortgages${qs({ q: l })}`} className="truncate hover:underline">{l}</Link>
                  <span className="tabular-nums">{n}</span>
                </li>
              ))
            ) : (
              <li className="text-mut">No lenders on file yet.</li>
            )}
          </ul>
        </section>
      </div>

      <form className="mt-4 flex flex-wrap items-end gap-2" action="/mortgages">
        <label className="grid gap-1 text-xs text-mut">
          Show
          <select name="filter" defaultValue={book.filter} className="rounded border border-line bg-card px-2 py-2 text-sm text-ink">
            <option value="">All mortgage clients</option>
            {Object.entries(BOOK_FILTERS).filter(([k]) => k !== "any" && k !== "none").map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-mut">
          Search name or lender
          <input name="q" defaultValue={query.q} className="w-56 rounded border border-line bg-card px-2 py-2 text-sm text-ink" />
        </label>
        <input type="hidden" name="sort" value={book.sort} />
        <input type="hidden" name="dir" value={book.dir} />
        <button className="btn btn-pri">Apply</button>
        {(book.filter || query.q) && <Link href="/mortgages" className="btn">Clear</Link>}
        <a href={exportHref} className="btn ml-auto">⬇ Download for Excel</a>
      </form>

      <p className="mt-3 text-sm text-mut">
        {book.rows.length} of {s.clients} clients{book.filter ? ` · ${BOOK_FILTERS[book.filter as keyof typeof BOOK_FILTERS]}` : ""} · sorted by {BOOK_SORTS[book.sort].toLowerCase()}. Click a column heading to sort.
      </p>

      <div className="card mt-2 overflow-x-auto">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="bg-soft text-left text-xs uppercase tracking-wide text-mut">
            <tr>
              <th className="px-3 py-2"><Link href={sortLink("name")}>Client{arrow("name")}</Link></th>
              <th className="px-3 py-2"><Link href={sortLink("lender")}>Lender{arrow("lender")}</Link></th>
              <th className="px-3 py-2"><Link href={sortLink("type")}>Type{arrow("type")}</Link></th>
              <th className="px-3 py-2"><Link href={sortLink("rate")}>Rate{arrow("rate")}</Link></th>
              <th className="px-3 py-2"><Link href={sortLink("maturity")}>Maturity{arrow("maturity")}</Link></th>
              <th className="px-3 py-2 text-right"><Link href={sortLink("balance")}>Balance{arrow("balance")}</Link></th>
              <th className="px-3 py-2 text-right">At maturity (est.)</th>
              <th className="px-3 py-2">Contact</th>
            </tr>
          </thead>
          <tbody>
            {book.rows.map((r) => (
              <tr key={r.id} className="border-t border-line align-top hover:bg-gold-soft/50">
                <td className="px-3 py-2">
                  <Link href={`/contacts/${r.id}`} className="font-medium text-acc hover:underline">{r.name}</Link>
                  {r.arrangedByLeo && <span className="pill ml-2">Yours</span>}
                </td>
                <td className="px-3 py-2">{r.lender ?? <span className="text-mut">—</span>}{r.product && <div className="text-xs text-mut">{r.product}</div>}</td>
                <td className="px-3 py-2">{r.rateTypeLabel || <span className="text-mut">Add</span>}</td>
                <td className="px-3 py-2 tabular-nums">{r.rateLabel || <span className="text-mut">Add</span>}</td>
                <td className="px-3 py-2">
                  {r.maturityDate ? fullDate(r.maturityDate) : <span className="text-mut">—</span>}
                  {r.monthsLeft !== undefined && (
                    <div className={`text-xs ${r.monthsLeft < 0 ? "text-mut" : r.monthsLeft <= 6 ? "font-semibold text-gold-ink" : "text-mut"}`}>{months(r.monthsLeft)}</div>
                  )}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{money(r.balance)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(r.balanceAtMaturity)}</td>
                <td className="px-3 py-2 text-xs">
                  {r.phone && <a href={`tel:${r.phone}`} className="block hover:underline">{r.phone}</a>}
                  {r.email && <a href={`mailto:${r.email}`} className="block truncate hover:underline">{r.email}</a>}
                </td>
              </tr>
            ))}
            {!book.rows.length && (
              <tr><td colSpan={8} className="px-3 py-8 text-center text-mut">No clients match. Try another filter.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-mut">Balances at maturity are estimates from the balance, rate and payment on file. Variable rates follow the prime rate on file.</p>
    </Shell>
  );
}
