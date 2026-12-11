import Link from "next/link";
import { revalidatePath } from "next/cache";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { loadSampleData, removeSampleData } from "@/lib/seed";
import { todayToronto } from "@/lib/dates";
import { deleteFilter, saveFilter } from "@/lib/bulk-actions";
import { PAGE_SIZE, SORTS, applyFilter, facets, filterFromParams, filterToQuery, isFiltered, taskCounts } from "@/lib/contact-filter";
import { Shell } from "@/components/Shell";
import { ContactImport } from "./import";
import { BulkBar, SelectPage } from "./bulk-bar";
import { ICONS, LeadRow } from "./lead-row";
import { AutoSelect } from "./auto-select";
import { leadStats } from "@/lib/lead-stats";
import { MORTGAGE_FILTERS } from "@/lib/mortgage";

async function loadSamples() {
  "use server";
  await loadSampleData();
  revalidatePath("/", "layout");
}
async function removeSamples() {
  "use server";
  await removeSampleData();
  revalidatePath("/", "layout");
}

const STAGES = ["New lead", "Active buyer", "Active seller", "Past client", "Sphere"];
const PINS: [string, string][] = [
  ["sort=active", "🔥 Most active lately"],
  ["priority=1", "1st priority"],
  ["priority=2", "2nd priority"],
  ["priority=3", "3rd priority"],
  ["score=hot", "Hot"],
  ["score=warm", "Warm"],
  ["score=nurture", "Nurture"],
  ["tasks=overdue", "Overdue tasks"],
  ["alerts=on", "Street Match"],
  ["mortgage=renew-6", "🏦 Renewing in 6 months"],
  ["mortgage=renew-12", "🏦 Maturing in 12 months"],
  ["mortgage=fixed", "Fixed rate"],
  ["mortgage=variable", "Variable rate"],
];

export default async function ContactsPage({ searchParams }: PageProps<"/contacts">) {
  await connection();
  const sp = await searchParams;
  const f = filterFromParams(sp);
  const page = Math.max(1, Number(typeof sp.page === "string" ? sp.page : 1) || 1);
  const store = getStore();
  const [settings, contacts, tasks, saved, campaigns, emails, activities, conversations, messages] = await Promise.all([
    store.getSettings(),
    store.list("contacts"),
    store.list("tasks"),
    store.list("saved_filters"),
    store.list("campaigns"),
    store.list("email_designs"),
    store.list("activities", undefined, { columns: ["id", "contactId", "kind", "date", "createdAt", "at"] }),
    store.list("conversations"),
    store.list("messages", undefined, { columns: ["id", "conversationId", "direction", "status", "channel", "createdAt"] }),
  ]);
  const today = todayToronto();
  const counts = taskCounts(tasks, today);
  const matching = applyFilter(contacts, f, counts, settings.primeRate);
  const sizeParam = Number(typeof sp.size === "string" ? sp.size : PAGE_SIZE);
  const size = [10, 25, 50, 100].includes(sizeParam) ? sizeParam : PAGE_SIZE;
  const pages = Math.max(1, Math.ceil(matching.length / size));
  const current = Math.min(page, pages);
  const shown = matching.slice((current - 1) * size, current * size);
  const stats = leadStats(activities, conversations, messages, tasks, today);
  const now = new Date();
  const { sources, tags, leadTypes } = facets(contacts);
  const hasSamples = contacts.some((c) => c.sample);
  const query = filterToQuery(f);
  const pageLink = (n: number, sz = size) => `/contacts?${filterToQuery(f, { page: String(n), ...(sz !== PAGE_SIZE ? { size: String(sz) } : {}) })}`;
  const pageNums = [...new Set([1, current - 2, current - 1, current, current + 1, current + 2, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const PIN_ICON: Record<string, string> = { "priority=1": "1", "priority=2": "2", "priority=3": "3", "score=hot": "🔥", "score=warm": "🙂", "score=nurture": "🥶" };
  const pin = (q: string, label: string, key: string) => {
    const on = query === q || (q && query.split("&").filter((x) => !x.startsWith("sort=")).join("&") === q);
    const icon = PIN_ICON[q];
    return (
      <Link key={key} href={on ? "/contacts" : `/contacts?${q}`} aria-current={on ? "true" : undefined}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-[3px] text-[13px] ${on ? "border-[var(--acc)] bg-[var(--acc)] text-white" : "border-[var(--line)] bg-[var(--soft)] text-[var(--mut)] hover:border-[var(--acc)] hover:text-[var(--acc)] dark:border-line dark:bg-soft"}`}>
        {icon ? <span className={/\d/.test(icon) ? "grid h-4 w-4 place-items-center rounded-[3px] bg-[var(--navy)] text-[10px] font-bold text-white" : ""}>{icon}</span> : null}
        {label}
      </Link>
    );
  };
  const keep = Object.entries({ stage: f.stage, tag: f.tag, source: f.source, leadType: f.leadType, score: f.score, priority: f.priority, tasks: f.tasks, alerts: f.alerts, campaign: f.campaign, mortgage: f.mortgage, rateMin: f.rateMin, rateMax: f.rateMax, lender: f.lender }).filter(([, v]) => v) as [string, string][];
  const from = shown.length ? (current - 1) * size + 1 : 0;
  const pager =
    pages > 1 ? (
      <nav aria-label="Pages" className="flex flex-wrap items-center gap-1 text-[13px] text-[var(--ink)] dark:text-ink">
        {current > 1 ? <Link className="px-2 py-1 hover:text-[var(--acc)]" href={pageLink(current - 1)}>← PREV</Link> : <span className="px-2 py-1 text-[#b8bec6]">← PREV</span>}
        {pageNums.map((n, i) => (
          <span key={n} className="flex items-center gap-1">
            {i && n - pageNums[i - 1] > 1 ? <span className="px-1">…</span> : null}
            <Link href={pageLink(n)} aria-current={n === current ? "page" : undefined} className={`grid h-7 min-w-7 place-items-center rounded-full px-1.5 ${n === current ? "bg-[var(--acc)] text-white" : "hover:text-[var(--acc)]"}`}>{n}</Link>
          </span>
        ))}
        {current < pages ? <Link className="px-2 py-1 hover:text-[var(--acc)]" href={pageLink(current + 1)}>NEXT →</Link> : <span className="px-2 py-1 text-[#b8bec6]">NEXT →</span>}
      </nav>
    ) : null;
  const toolbarBtn = "flex cursor-pointer list-none items-center gap-1.5 text-[14px] font-semibold tracking-wide text-[var(--acc)] uppercase hover:text-[var(--navy)]";
  const chevron = <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M6 9l6 6 6-6" /></svg>;

  return (
    <Shell wide active="/contacts">
      <div className="overflow-hidden rounded border border-[var(--line)] bg-card shadow-sm dark:border-line">
        {/* Toolbar, as in AgentLocator */}
        <div className="flex flex-wrap items-start gap-x-8 gap-y-2 border-b border-[var(--line)] px-4 py-3 dark:border-line">
          <details className="group">
            <summary className={toolbarBtn}><svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 text-[#e2a030]" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 12a8 8 0 1 1-2.3-5.7M20 4v4h-4" /></svg>Apply actions {chevron}</summary>
            <div className="mt-3 w-[min(56rem,85vw)]">
              <BulkBar total={matching.length} query={query} campaigns={campaigns.map((c) => ({ id: c.id, name: c.name }))} emails={emails.map((e) => ({ id: e.id, name: e.name }))} tags={tags} />
            </div>
          </details>
          <details className="group">
            <summary className={toolbarBtn}><svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 5h18l-7 8v6l-4 2v-8z" /></svg>Apply saved filter {chevron}</summary>
            <div className="mt-3 min-w-[16rem] rounded-lg border border-[var(--line)] p-2 dark:border-line">
              {saved.length ? saved.map((sv) => (
                <div key={sv.id} className="flex items-center justify-between gap-3 rounded px-2 py-1.5 hover:bg-[var(--acc2)] dark:hover:bg-soft">
                  <Link href={`/contacts?${sv.query}`} className="text-[14px] text-[var(--acc)]">{sv.name}</Link>
                  <form action={deleteFilter}>
                    <input type="hidden" name="id" value={sv.id} />
                    <button className="text-mut hover:text-bad" aria-label={`Remove saved filter ${sv.name}`}>×</button>
                  </form>
                </div>
              )) : <p className="px-2 py-1.5 text-[13px] text-mut">No saved filters yet. Set filters below, then save them.</p>}
            </div>
          </details>
          <Link href="/contacts/new" className={toolbarBtn}><span className="grid h-5 w-5 place-items-center rounded-full border-2 border-[#e4407b] text-[#e4407b]"><svg viewBox="0 0 24 24" aria-hidden="true" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3"><path d={ICONS.plus} /></svg></span>Add new lead</Link>
          <details className="group">
            <summary className={toolbarBtn}>Import {chevron}</summary>
            <div className="mt-3"><ContactImport /><Link href="/contacts/import-history" className="mt-2 inline-block text-[14px] normal-case text-acc underline">Import AgentLocator history (notes, texts, emails, homes viewed)</Link></div>
          </details>
          <Link href="/contacts/duplicates" className={toolbarBtn}>Find duplicates</Link>
          <form>
            {hasSamples ? <button formAction={removeSamples} className={toolbarBtn}>Remove sample data</button> : contacts.length ? null : <button formAction={loadSamples} className={toolbarBtn}>Load sample data</button>}
          </form>
        </div>

        {/* Pinned filters */}
        <nav aria-label="Pinned filters" className="flex flex-wrap items-center gap-1.5 border-b border-[var(--line)] px-4 py-2.5 dark:border-line">
          <span className="mr-1 text-[14px] text-ink">📌 Pinned:</span>
          {PINS.map(([q, l]) => pin(q, l, q))}
          {tags.filter((t) => ["AgentLocator", "BoldTrail", "LinkedIn", "KITS", "Facebook", "Phone contacts"].includes(t)).map((t) => pin(`tag=${encodeURIComponent(t)}`, t, `t-${t}`))}
          {saved.map((sv) => pin(sv.query, sv.name, sv.id))}
        </nav>

        {/* Filters */}
        <details className="border-b border-[var(--line)] bg-[var(--soft)] dark:border-line dark:bg-soft" open={isFiltered(f) || undefined}>
          <summary className="flex cursor-pointer list-none items-center gap-1.5 px-4 py-3 text-[14px] font-semibold tracking-wide text-[var(--ink)] uppercase dark:text-ink">
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 text-[var(--acc)]" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 5h18l-7 8v6l-4 2v-8z" /></svg>Filters {chevron}
          </summary>
          <div className="px-4 pb-4">
            <form className="grid gap-2 sm:flex sm:flex-wrap" action="/contacts">
              {f.q ? <input type="hidden" name="q" value={f.q} /> : null}
              <Select name="stage" label="Stage" value={f.stage} options={STAGES} />
              <Select name="tag" label="Tag" value={f.tag} options={tags} />
              <Select name="source" label="Source" value={f.source} options={sources} />
              {leadTypes.length ? <Select name="leadType" label="Lead type" value={f.leadType} options={leadTypes} /> : null}
              <Select name="score" label="Score" value={f.score} options={["hot", "warm", "nurture", "unknown"]} />
              <Select name="priority" label="Priority" value={f.priority} options={["1", "2", "3", "any"]} labels={{ 1: "1st", 2: "2nd", 3: "3rd", any: "Any priority" }} />
              <Select name="tasks" label="Tasks" value={f.tasks} options={["open", "overdue"]} labels={{ open: "Has open tasks", overdue: "Has overdue tasks" }} />
              <Select name="alerts" label="Street Match" value={f.alerts} options={["on", "off"]} labels={{ on: "Alerts on", off: "Not enrolled" }} />
              <Select name="campaign" label="Drip" value={f.campaign} options={["any", "none", ...campaigns.map((k) => k.id)]} labels={{ any: "On any drip", none: "Not on a drip", ...Object.fromEntries(campaigns.map((k) => [k.id, k.name])) }} />
              <Select name="mortgage" label="Mortgage" value={f.mortgage} options={Object.keys(MORTGAGE_FILTERS)} labels={MORTGAGE_FILTERS} />
              <input name="rateMin" defaultValue={f.rateMin} inputMode="decimal" placeholder="Rate from %" aria-label="Rate from (%)" className="field !w-32" />
              <input name="rateMax" defaultValue={f.rateMax} inputMode="decimal" placeholder="Rate to %" aria-label="Rate to (%)" className="field !w-32" />
              <input name="lender" defaultValue={f.lender} placeholder="Lender" aria-label="Lender" className="field !w-40" />
              {f.sort ? <input type="hidden" name="sort" value={f.sort} /> : null}
              <button className="btn">Apply filters</button>
              {isFiltered(f) ? <Link href="/contacts" className="btn">Clear</Link> : null}
            </form>
            {isFiltered(f) ? (
              <form action={saveFilter} className="mt-3 flex flex-wrap items-center gap-2">
                <input type="hidden" name="query" value={query} />
                <label className="text-sm text-mut" htmlFor="filter-name">Save this filter as</label>
                <input id="filter-name" name="name" required maxLength={60} className="field w-auto" placeholder="e.g. Hot Barrie buyers" />
                <button className="btn">Save</button>
              </form>
            ) : null}
          </div>
        </details>

        {/* Sort, rows per page and search */}
        <form action="/contacts" role="search" className="flex flex-wrap items-center gap-2 px-4 pt-4">
          {keep.map(([k2, v]) => <input key={k2} type="hidden" name={k2} value={v} />)}
          <AutoSelect name="sort" label="Sort" value={f.sort ?? "newest"} options={Object.entries(SORTS)} />
          <AutoSelect name="size" label="Rows per page" value={String(size)} options={[["10", "10"], ["25", "25"], ["50", "50"], ["100", "100"]]} />
          <div className="ml-auto flex w-full items-center overflow-hidden rounded-full border border-[var(--line)] bg-card sm:w-[28rem] dark:border-line">
            <svg viewBox="0 0 24 24" aria-hidden="true" className="ml-3 h-4 w-4 shrink-0 text-[var(--mut)]" fill="none" stroke="currentColor" strokeWidth="2"><path d={ICONS.search} /></svg>
            <label htmlFor="q" className="sr-only">Search leads</label>
            <input id="q" name="q" type="search" defaultValue={f.q} placeholder="Enter search criteria..." className="min-w-0 flex-1 bg-transparent px-2 py-1.5 text-[14px] italic outline-none" />
            <button className="rounded-full bg-[var(--acc)] px-8 py-1.5 text-[14px] text-white hover:bg-[var(--navy)]">Search</button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-[13px] text-[var(--ink)] dark:text-ink">
          <span>Showing {from.toLocaleString()}-{((current - 1) * size + shown.length).toLocaleString()} of {matching.length.toLocaleString()}</span>
          {pager}
        </div>

        {shown.length ? (
          <div className="overflow-x-auto px-4 pb-2">
            <table className="w-full border-collapse border border-[var(--line)] text-[15px] dark:border-line">
              <thead>
                <tr className="bg-[var(--soft)] text-left text-[12px] text-[var(--ink)] uppercase dark:bg-soft dark:text-ink">
                  <th className="border-b border-[var(--line)] px-3 py-3 text-center dark:border-line"><SelectPage /></th>
                  {["Info", "Pipeline/Status/Type", "Reg/Source", "Price/City", "Timeline", "Activity", "Last contact", "Tasks"].map((h) => (
                    <th key={h} className="border-b border-l border-[var(--line)] px-3 py-3 font-semibold whitespace-nowrap dark:border-line">
                      <span className="flex items-center justify-between gap-2">{h}{chevron}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((c) => <LeadRow key={c.id} c={c} s={stats.get(c.id)} now={now} />)}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="m-4 rounded border border-dashed border-line p-8 text-center">
            <h2 className="text-lg">{contacts.length ? "No leads match" : "No contacts yet"}</h2>
            <p className="mt-2 text-mut">{contacts.length ? "Try clearing a filter." : "Import your contacts above, or load the sample data to try things out."}</p>
          </div>
        )}

        <div className="flex justify-end px-4 py-3">{pager}</div>
      </div>
    </Shell>
  );
}

function Select({ name, label, value, options, labels = {} }: { name: string; label: string; value?: string; options: string[]; labels?: Record<string, string> }) {
  return (
    <select name={name} aria-label={label} defaultValue={value ?? ""} className="field w-auto max-w-[14rem]">
      <option value="">{label}: all</option>
      {options.map((o) => (
        <option key={o} value={o}>{labels[o] ?? o}</option>
      ))}
    </select>
  );
}
