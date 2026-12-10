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
import { LeadRow } from "./lead-row";
import { leadStats } from "@/lib/lead-stats";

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
  ["priority=1", "1st priority"],
  ["priority=2", "2nd priority"],
  ["priority=3", "3rd priority"],
  ["score=hot", "Hot"],
  ["score=warm", "Warm"],
  ["score=nurture", "Nurture"],
  ["tasks=overdue", "Overdue tasks"],
  ["alerts=on", "Street Match"],
];

export default async function ContactsPage({ searchParams }: PageProps<"/contacts">) {
  await connection();
  const sp = await searchParams;
  const f = filterFromParams(sp);
  const page = Math.max(1, Number(typeof sp.page === "string" ? sp.page : 1) || 1);
  const store = getStore();
  const [contacts, tasks, saved, campaigns, emails, activities, conversations, messages] = await Promise.all([
    store.list("contacts"),
    store.list("tasks"),
    store.list("saved_filters"),
    store.list("campaigns"),
    store.list("email_designs"),
    store.list("activities"),
    store.list("conversations"),
    store.list("messages"),
  ]);
  const today = todayToronto();
  const counts = taskCounts(tasks, today);
  const matching = applyFilter(contacts, f, counts);
  const sizeParam = Number(typeof sp.size === "string" ? sp.size : PAGE_SIZE);
  const size = [10, 25, 50, 100].includes(sizeParam) ? sizeParam : PAGE_SIZE;
  const pages = Math.max(1, Math.ceil(matching.length / size));
  const current = Math.min(page, pages);
  const shown = matching.slice((current - 1) * size, current * size);
  const stats = leadStats(activities, conversations, messages, tasks, today);
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const lastTouch = (id: string, fallback?: string) => stats.get(id)?.lastContact ?? fallback;
  const summary: [string, number, string][] = [
    ["New this week", matching.filter((c) => c.createdAt >= weekAgo).length, "text-gold"],
    ["Hot", matching.filter((c) => c.score === "hot").length, "text-[#f3a37a]"],
    ["Never contacted", matching.filter((c) => !lastTouch(c.id, c.lastContactedAt)).length, "text-white"],
    ["Overdue tasks", matching.filter((c) => counts.get(c.id)?.overdue).length, "text-[#f3a37a]"],
  ];
  const { sources, tags, leadTypes } = facets(contacts);
  const hasSamples = contacts.some((c) => c.sample);
  const query = filterToQuery(f);
  const pageLink = (n: number, sz = size) => `/contacts?${filterToQuery(f, { page: String(n), ...(sz !== PAGE_SIZE ? { size: String(sz) } : {}) })}`;
  const pageNums = [...new Set([1, current - 2, current - 1, current, current + 1, current + 2, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const chip = (q: string, label: string, key: string) => {
    const on = query === q || (q && query.split("&").filter((x) => !x.startsWith("sort=")).join("&") === q);
    return (
      <Link key={key} href={on ? "/contacts" : `/contacts?${q}`} aria-current={on ? "true" : undefined} className={`pill !text-[13px] ${on ? "!border-ink !bg-ink !text-bg" : ""}`}>
        {label}
      </Link>
    );
  };

  return (
    <Shell active="/contacts" title="Contacts" sub={`${contacts.length.toLocaleString()} contacts`}>
      <div className="mb-4 flex flex-wrap gap-2">
        <Link href="/contacts/new" className="btn btn-pri">Add contact</Link>
        <details className="group">
          <summary className="btn cursor-pointer list-none">Import contacts</summary>
          <div className="mt-3"><ContactImport /></div>
        </details>
        <Link href="/contacts/duplicates" className="btn">Find duplicates</Link>
        <form>
          {hasSamples ? <button formAction={removeSamples} className="btn">Remove sample data</button> : contacts.length ? null : <button formAction={loadSamples} className="btn">Load sample data</button>}
        </form>
      </div>

      <nav aria-label="Pinned filters" className="mb-3 flex flex-wrap items-center gap-1.5">
        <span className="text-sm text-mut">Pinned:</span>
        {PINS.map(([q, l]) => chip(q, l, q))}
        {tags.filter((t) => ["AgentLocator", "BoldTrail", "LinkedIn", "KITS", "Facebook", "Phone contacts"].includes(t)).map((t) => chip(`tag=${encodeURIComponent(t)}`, t, `t-${t}`))}
        {saved.map((s) => (
          <span key={s.id} className="inline-flex items-center">
            {chip(s.query, s.name, s.id)}
            <form action={deleteFilter}>
              <input type="hidden" name="id" value={s.id} />
              <button className="ml-0.5 px-1 text-mut hover:text-bad" aria-label={`Remove saved filter ${s.name}`}>×</button>
            </form>
          </span>
        ))}
      </nav>

      <form className="mb-3 grid gap-2 sm:flex sm:flex-wrap" action="/contacts" role="search">
        <label htmlFor="q" className="sr-only">Search contacts</label>
        <input id="q" name="q" type="search" defaultValue={f.q} placeholder="Search name, street, postal code, email, phone, tag…" className="field sm:max-w-xs" />
        <Select name="stage" label="Stage" value={f.stage} options={STAGES} />
        <Select name="tag" label="Tag" value={f.tag} options={tags} />
        <Select name="source" label="Source" value={f.source} options={sources} />
        {leadTypes.length ? <Select name="leadType" label="Lead type" value={f.leadType} options={leadTypes} /> : null}
        <Select name="score" label="Score" value={f.score} options={["hot", "warm", "nurture", "unknown"]} />
        <Select name="priority" label="Priority" value={f.priority} options={["1", "2", "3", "any"]} labels={{ 1: "1st", 2: "2nd", 3: "3rd", any: "Any priority" }} />
        <Select name="tasks" label="Tasks" value={f.tasks} options={["open", "overdue"]} labels={{ open: "Has open tasks", overdue: "Has overdue tasks" }} />
        <Select name="alerts" label="Street Match" value={f.alerts} options={["on", "off"]} labels={{ on: "Alerts on", off: "Not enrolled" }} />
        <select name="sort" aria-label="Sort" defaultValue={f.sort ?? "newest"} className="field w-auto">
          {Object.entries(SORTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <button className="btn">Filter</button>
        {isFiltered(f) ? <Link href="/contacts" className="btn">Clear</Link> : null}
      </form>

      {isFiltered(f) ? (
        <form action={saveFilter} className="mb-3 flex flex-wrap items-center gap-2">
          <input type="hidden" name="query" value={query} />
          <label className="text-sm text-mut" htmlFor="filter-name">Save this filter as</label>
          <input id="filter-name" name="name" required maxLength={60} className="field w-auto" placeholder="e.g. Hot Barrie buyers" />
          <button className="btn">Save</button>
        </form>
      ) : null}

      <BulkBar
        total={matching.length}
        query={query}
        campaigns={campaigns.map((c) => ({ id: c.id, name: c.name }))}
        emails={emails.map((e) => ({ id: e.id, name: e.name }))}
        tags={tags}
      />

      <section aria-label="At a glance" className="mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-navy text-white shadow-sm sm:grid-cols-5">
        <div className="col-span-2 px-5 py-4 sm:col-span-1">
          <div className="font-serif text-3xl leading-none text-gold">{matching.length.toLocaleString()}</div>
          <div className="mt-1 text-[13px] text-white/70">{isFiltered(f) ? "matching leads" : "leads & contacts"}</div>
        </div>
        {summary.map(([label, n, tone]) => (
          <div key={label} className="border-white/10 px-5 py-4 sm:border-l">
            <div className={`font-serif text-2xl leading-none ${tone}`}>{n.toLocaleString()}</div>
            <div className="mt-1 text-[13px] text-white/70">{label}</div>
          </div>
        ))}
      </section>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm text-mut">
        <span>
          Showing {shown.length ? ((current - 1) * size + 1).toLocaleString() : 0}–{((current - 1) * size + shown.length).toLocaleString()} of {matching.length.toLocaleString()}
        </span>
        <span className="flex items-center gap-1">
          Show
          {[10, 25, 50, 100].map((n) => (
            <Link key={n} href={pageLink(1, n)} aria-current={n === size ? "true" : undefined} className={`rounded-md px-2 py-0.5 ${n === size ? "bg-navy text-white" : "hover:bg-soft"}`}>{n}</Link>
          ))}
        </span>
      </div>

      {shown.length ? (
        <div className="overflow-x-auto rounded-2xl border border-line bg-card shadow-sm">
          <table className="w-full border-collapse text-[15px]">
            <thead>
              <tr className="bg-navy text-left text-[12px] tracking-wide text-white/85 uppercase">
                <th className="px-3 py-3"><SelectPage /></th>
                {["Lead", "Stage / type", "Registered / source", "Price / city", "Timeline", "Last contact", "Tasks", ""].map((h, i) => (
                  <th key={i} className="px-3 py-3 font-semibold whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => <LeadRow key={c.id} c={c} s={stats.get(c.id)} now={now} />)}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-line p-8 text-center">
          <h2 className="text-2xl">{contacts.length ? "No contacts match" : "No contacts yet"}</h2>
          <p className="mt-2 text-mut">{contacts.length ? "Try clearing a filter." : "Import your contacts above, or load the sample data to try things out."}</p>
        </div>
      )}

      {pages > 1 ? (
        <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center justify-end gap-1 text-sm">
          {current > 1 ? <Link className="rounded-md px-3 py-1.5 hover:bg-soft" href={pageLink(current - 1)}>← Prev</Link> : null}
          {pageNums.map((n, i) => (
            <span key={n} className="flex items-center gap-1">
              {i && n - pageNums[i - 1] > 1 ? <span className="px-1 text-mut">…</span> : null}
              <Link href={pageLink(n)} aria-current={n === current ? "page" : undefined} className={`grid h-8 min-w-8 place-items-center rounded-full px-2 ${n === current ? "bg-gold font-semibold text-navy" : "hover:bg-soft"}`}>{n}</Link>
            </span>
          ))}
          {current < pages ? <Link className="rounded-md px-3 py-1.5 hover:bg-soft" href={pageLink(current + 1)}>Next →</Link> : null}
        </nav>
      ) : null}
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
