import Link from "next/link";
import { revalidatePath } from "next/cache";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { loadSampleData, removeSampleData } from "@/lib/seed";
import { todayToronto } from "@/lib/dates";
import { deleteFilter, saveFilter } from "@/lib/bulk-actions";
import { PAGE_SIZE, SORTS, applyFilter, facets, filterFromParams, filterToQuery, isFiltered, priceRange, taskCounts } from "@/lib/contact-filter";
import { PriorityBadge, ScorePill, Shell, when } from "@/components/Shell";
import { ContactImport } from "./import";
import { BulkBar, SelectPage } from "./bulk-bar";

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
  const [contacts, tasks, saved, campaigns, emails] = await Promise.all([
    store.list("contacts"),
    store.list("tasks"),
    store.list("saved_filters"),
    store.list("campaigns"),
    store.list("email_designs"),
  ]);
  const today = todayToronto();
  const counts = taskCounts(tasks, today);
  const matching = applyFilter(contacts, f, counts);
  const pages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const shown = matching.slice((Math.min(page, pages) - 1) * PAGE_SIZE, Math.min(page, pages) * PAGE_SIZE);
  const { sources, tags, leadTypes } = facets(contacts);
  const hasSamples = contacts.some((c) => c.sample);
  const query = filterToQuery(f);
  const pageLink = (n: number) => `/contacts?${filterToQuery(f, { page: String(n) })}`;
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
        {tags.filter((t) => ["AgentLocator", "BoldTrail", "LinkedIn", "Facebook", "Phone contacts"].includes(t)).map((t) => chip(`tag=${encodeURIComponent(t)}`, t, `t-${t}`))}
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

      <p className="mb-2 text-sm text-mut">
        {matching.length.toLocaleString()} {isFiltered(f) ? "matching" : "contacts"}
        {pages > 1 ? `, page ${Math.min(page, pages)} of ${pages}` : ""}
      </p>

      {shown.length ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[15px]">
            <thead>
              <tr className="text-left text-sm text-mut">
                <th className="border-b border-line px-2 py-2"><SelectPage /></th>
                {["Name", "Stage / type", "Source", "Price / city", "Timeline", "Last contact", "Tasks", "Score"].map((h) => (
                  <th key={h} className="border-b border-line px-2 py-2 font-semibold whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((c) => {
                const t = counts.get(c.id);
                return (
                  <tr key={c.id} className="align-top">
                    <td className="border-b border-line px-2 py-2.5">
                      <input type="checkbox" name="ids" value={c.id} form="bulk" className="h-4 w-4" aria-label={`Select ${c.name}`} />
                    </td>
                    <td className="border-b border-line px-2 py-2.5 min-w-[14rem]">
                      <Link className="font-semibold text-acc" href={`/contacts/${c.id}`}>{c.name || "(no name)"}</Link>
                      <PriorityBadge p={c.priority} />
                      {c.sample ? <span className="pill ml-2">Sample</span> : null}
                      <div className="text-sm text-mut">{[c.phone, c.email].filter(Boolean).join(" · ")}</div>
                      {c.tags?.length ? (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {c.tags.slice(0, 4).map((tag) => (
                            <Link key={tag} href={`/contacts?tag=${encodeURIComponent(tag)}`} className="rounded-full bg-acc2 px-2 py-0.5 text-[12px] text-acc">{tag}</Link>
                          ))}
                          {c.tags.length > 4 ? <span className="text-[12px] text-mut">+{c.tags.length - 4}</span> : null}
                        </div>
                      ) : null}
                    </td>
                    <td className="border-b border-line px-2 py-2.5">{c.stage}<div className="text-sm text-mut">{c.leadType}</div></td>
                    <td className="border-b border-line px-2 py-2.5">{c.source}<div className="text-sm text-mut whitespace-nowrap">{c.createdAt.slice(0, 10)}</div></td>
                    <td className="border-b border-line px-2 py-2.5">{priceRange(c) || <span className="text-mut">–</span>}<div className="text-sm text-mut">{c.city}</div></td>
                    <td className="border-b border-line px-2 py-2.5">{c.timeline ?? c.qualification?.timeline ?? <span className="text-mut">–</span>}</td>
                    <td className="border-b border-line px-2 py-2.5 whitespace-nowrap">{c.lastContactedAt ? when(c.lastContactedAt) : <span className="text-mut">Never</span>}</td>
                    <td className="border-b border-line px-2 py-2.5 whitespace-nowrap">
                      {t?.open ? <span className={t.overdue ? "font-semibold text-bad" : ""}>{t.open} open{t.overdue ? `, ${t.overdue} late` : ""}</span> : <span className="text-mut">0</span>}
                    </td>
                    <td className="border-b border-line px-2 py-2.5"><ScorePill score={c.score} /></td>
                  </tr>
                );
              })}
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
        <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center gap-2">
          {page > 1 ? <Link className="btn" href={pageLink(page - 1)}>Previous</Link> : null}
          <span className="text-sm text-mut">Page {Math.min(page, pages)} of {pages}</span>
          {page < pages ? <Link className="btn" href={pageLink(page + 1)}>Next</Link> : null}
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
