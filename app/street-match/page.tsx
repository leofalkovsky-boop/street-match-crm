import Link from "next/link";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { matchContacts } from "@/lib/street-match";
import { Shell } from "@/components/Shell";
import { MatchMap } from "./map";
import { AlertsPanel } from "./alerts-panel";
import { canEmail } from "@/lib/email/send";
import { confirmCallTasks, toggleAlert } from "@/lib/alert-actions";
import { HomesMap } from "./homes-map";
import { earthUrl, mapsUrl } from "@/lib/maps";
import { EVAL_TASK_PREFIX } from "@/lib/evaluations";

const money = (n?: number) => (n ? "$" + Math.round(n).toLocaleString("en-CA") : "");

export default async function StreetMatchPage({ searchParams }: PageProps<"/street-match">) {
  await connection();
  const sp = await searchParams;
  const store = getStore();
  const [listings, contacts, settings] = await Promise.all([store.list("listings", { status: "active" }), store.list("contacts"), store.getSettings()]);
  const evalTasks = (await store.list("tasks")).filter((t) => !t.done && t.title.startsWith(EVAL_TASK_PREFIX)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const sorted = listings.sort((a, b) => b.listedAt.localeCompare(a.listedAt));
  const radius = Math.min(10, Math.max(0.5, Number(sp.r) || settings.defaultRadiusMi));
  const selected = sorted.find((l) => l.id === sp.listing) ?? sorted[0];
  const hits = selected ? matchContacts(selected, contacts, radius).filter((h) => !h.contact.matchRadiusMi || h.distanceMi <= radius) : [];
  const first = (n: string) => n.split(" ")[0] || "there";
  const enrolled = contacts.flatMap((c) => (c.homeAlerts ?? []).map((a) => ({ c, a })));
  const stats = {
    unmapped: enrolled.filter((x) => x.a.lat == null).length,
    enrolled: enrolled.length,
    active: enrolled.filter((x) => x.a.active).length,
    sending: enrolled.filter((x) => x.a.active && canEmail(x.c)).length,
    noConsent: enrolled.filter((x) => x.a.active && !canEmail(x.c)).length,
    paused: enrolled.filter((x) => !x.a.active).length,
    withAddressNotEnrolled: contacts.filter((c) => c.address && c.addressType !== "work" && !c.unsubscribedAt && !c.homeAlerts?.length).length,
  };

  return (
    <Shell wide active="/street-match" title="Street Match" sub="Homeowners who hear when homes near theirs list, sell or change price.">
      <EvaluationRequests rows={evalTasks.map((t) => ({ t, c: t.contactId ? byId.get(t.contactId) : undefined }))} />
      <div className="mb-10 grid gap-5 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <AlertsPanel stats={stats} />
        <AlertList rows={enrolled} q={typeof sp.q === "string" ? sp.q : ""} page={Number(sp.page) || 1} show={typeof sp.show === "string" ? sp.show : "all"} />
      </div>
      <details className="mb-8 rounded border border-[#d5dde6] bg-card">
        <summary className="cursor-pointer px-4 py-3 font-semibold text-[#1f3f63] dark:text-[#9cc3ee]">Map of enrolled homes</summary>
        <div className="p-3">
        <HomesMap
          homes={enrolled
            .filter(({ a }) => a.lat != null && a.lng != null)
            .map(({ c, a }) => ({ id: a.id, contactId: c.id, name: c.name, address: a.address, lat: a.lat!, lng: a.lng!, active: a.active, consent: canEmail(c) }))}
        />
        </div>
      </details>
      <h2 className="mb-3 text-2xl">Who lives near a new listing</h2>
      {!selected ? (
        <div className="rounded-md border border-dashed border-line p-8 text-center">
          <h2 className="text-lg">No listings yet</h2>
          <p className="mt-2 text-mut">Listings arrive from your MLS® feed once it&apos;s approved. Until then, load the sample data on the Contacts tab.</p>
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <section>
            <div className="flex gap-2 overflow-x-auto pb-2" aria-label="Choose a listing">
              {sorted.map((l) => (
                <Link
                  key={l.id}
                  href={`/street-match?listing=${l.id}&r=${radius}`}
                  aria-current={l.id === selected.id ? "true" : undefined}
                  className={`block max-w-60 shrink-0 rounded border px-3.5 py-2.5 ${l.id === selected.id ? "border-acc ring-1 ring-acc" : "border-line"}`}
                >
                  <b className="block truncate">{l.address}</b>
                  <span className="text-sm text-mut">{money(l.price)} · {matchContacts(l, contacts, radius).length} nearby</span>
                </Link>
              ))}
            </div>
            <form className="my-4 flex flex-wrap items-center gap-3" action="/street-match">
              <input type="hidden" name="listing" value={selected.id} />
              <label htmlFor="r" className="text-[15px]">Radius (miles)</label>
              <select id="r" name="r" defaultValue={String(radius)} className="field !w-auto">
                {[0.5, 1, 2, 3, 5, 7.5, 10].map((n) => <option key={n} value={n}>{n} mi</option>)}
              </select>
              <button className="btn">Update</button>
            </form>
            <MatchMap
              listing={{ lat: selected.lat!, lng: selected.lng!, address: selected.address }}
              radius={radius}
              contacts={contacts.filter((c) => c.lat != null).map((c) => ({ id: c.id, lat: c.lat!, lng: c.lng!, name: c.name, near: hits.some((h) => h.contact.id === c.id) }))}
            />
          </section>
          <section aria-live="polite">
            <div className="text-4xl font-semibold leading-none">{hits.length}</div>
            <h2 className="mt-2 text-2xl">contact{hits.length === 1 ? "" : "s"} within {radius} mi of {selected.address}</h2>
            <p className="mt-1 text-mut">{[money(selected.price), selected.beds && `${selected.beds} bed`, selected.baths && `${selected.baths} bath`].filter(Boolean).join(" · ")}</p>
            <ul className="mt-4 divide-y divide-line border-t border-line">
              {hits.map(({ contact: c, distanceMi }) => {
                const sms = `Hi ${first(c.name)}, a home just listed near you at ${selected.address}${selected.price ? ` for ${money(selected.price)}` : ""}, about ${distanceMi.toFixed(1)} miles from your place. Sales this close are the best guide to what yours is worth. Curious what it could sell for today? ${settings.agentName}`;
                return (
                  <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 py-3.5">
                    <div>
                      <b>{c.name}</b> <span className="text-sm text-mut">{c.stage}</span>
                      <div className="text-sm text-mut">{c.address}{c.geoQuality === "approximate" ? " (approximate location)" : ""}</div>
                    </div>
                    <div className="whitespace-nowrap text-right tabular-nums"><b>{distanceMi.toFixed(1)}</b> <span className="text-sm text-mut">mi</span></div>
                    <div className="col-span-2 flex flex-wrap gap-1.5">
                      {c.phone && !c.unsubscribedAt ? <a className="btn !min-h-10 text-sm" href={`sms:${c.phone}?&body=${encodeURIComponent(sms)}`}>Text</a> : null}
                      {c.phone ? <a className="btn !min-h-10 text-sm" href={`tel:${c.phone}`}>Call</a> : null}
                      {c.email && !c.unsubscribedAt ? (
                        <a className="btn !min-h-10 text-sm" href={`mailto:${c.email}?subject=${encodeURIComponent(`A home just listed near you, ${first(c.name)}`)}&body=${encodeURIComponent(sms)}`}>Email</a>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
            {!hits.length ? <p className="mt-3 text-mut">No contacts within this radius. Try widening it.</p> : null}
          </section>
        </div>
      )}
    </Shell>
  );
}

const PER_PAGE = 100;

function AlertList({ rows, q, page, show }: { rows: { c: import("@/lib/types").Contact; a: import("@/lib/types").HomeAlert }[]; q: string; page: number; show: string }) {
  const term = q.trim().toLowerCase();
  const list = rows
    .filter(({ c, a }) =>
      show === "on" ? a.active : show === "paused" ? !a.active : show === "ready" ? a.active && canEmail(c) : show === "consent" ? a.active && !!c.email && !canEmail(c) : show === "noemail" ? !c.email : true,
    )
    .filter(({ c, a }) => !term || [c.name, c.phone, c.email, a.address].join(" ").toLowerCase().includes(term))
    .sort((x, y) => x.c.name.localeCompare(y.c.name));
  const pages = Math.max(1, Math.ceil(list.length / PER_PAGE));
  const p = Math.min(Math.max(1, page), pages);
  const shown = list.slice((p - 1) * PER_PAGE, p * PER_PAGE);
  // Alerts are checked each morning at 10 am Toronto time (weekly ones a week after the last send).
  const nowMs = new Date().getTime();
  const next = (a: import("@/lib/types").HomeAlert) => {
    const fmt = (d: Date) => `${d.toLocaleDateString("en-US", { timeZone: "America/Toronto" })} 10:00 AM`;
    if (!a.active) return a.lastSentAt ? fmt(new Date(a.lastSentAt)) : "–";
    const base = a.lastSentAt && a.frequency === "weekly" ? new Date(new Date(a.lastSentAt).getTime() + 7 * 86_400_000) : new Date(nowMs + 86_400_000);
    return fmt(base.getTime() < nowMs ? new Date(nowMs + 86_400_000) : base);
  };
  const link = (extra: Record<string, string>) => `/street-match?${new URLSearchParams({ ...(q ? { q } : {}), show, ...extra }).toString()}#list`;
  const type = { street: "Street", radius: "Radius", building: "Building" } as const;
  const th = "border border-[#9cc3e6] bg-gradient-to-b from-[#dff0fb] to-[#b9daf2] px-2 py-1.5 text-left font-bold text-[#1f3f63] whitespace-nowrap";
  const td = "border-b border-[#e3e8ee] px-2 py-1.5 align-middle dark:border-line";
  const showing = Math.min(list.length, p * PER_PAGE);
  return (
    <section id="list" className="min-w-0">
      <h2 className="!font-sans text-[22px] font-bold text-ink">
        Current StreetMatch List <span className="font-normal">(Showing {showing.toLocaleString()} of {list.length.toLocaleString()} Homes on StreetMatch)</span>
      </h2>
      {p < pages ? <Link href={link({ page: String(p + 1) })} className="text-[13px] font-semibold text-[#2f8ad8] hover:underline">Show {PER_PAGE} More</Link> : null}
      <div className="mt-2 mb-2 flex flex-wrap items-center gap-2 border-t-2 border-[#1f3f63] pt-3 text-[13px]">
        <form action="/street-match#list" className="flex flex-wrap items-center gap-2" role="search">
          <label htmlFor="sm-q" className="sr-only">Search the Street Match list</label>
          <input id="sm-q" name="q" defaultValue={q} placeholder="Name, phone or address" className="rounded border border-[#b8c4d0] bg-card px-2 py-1" />
          <select name="show" defaultValue={show} aria-label="Show" className="rounded border border-[#b8c4d0] bg-card px-2 py-1">
            <option value="all">All homes</option>
            <option value="on">Active</option>
            <option value="paused">Not active</option>
            <option value="ready">Ready to send</option>
            <option value="consent">Has email, needs consent</option>
            <option value="noemail">No email yet</option>
          </select>
          <button className="rounded border border-[#9cc3e6] bg-gradient-to-b from-[#e9f4fc] to-[#b9daf2] px-3 py-1 font-semibold text-[#1f3f63]">Search</button>
          {q || show !== "all" ? <Link href="/street-match#list" className="rounded border border-[#b8c4d0] px-3 py-1">Clear</Link> : null}
        </form>
        <form action={confirmCallTasks} className="ml-auto">
          {shown.map(({ c, a }) => (a.active && !canEmail(c) ? <input key={a.id} type="hidden" name="contactId" value={c.id} /> : null))}
          <button className="rounded border border-[#b8c4d0] px-3 py-1 hover:border-[#2f8ad8]" title="Adds a call task for each person shown who hasn't agreed to emails yet">
            Call to confirm alerts ({new Set(shown.filter(({ c, a }) => a.active && !canEmail(c)).map(({ c }) => c.id)).size})
          </button>
        </form>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] border-collapse text-[13px]">
          <thead>
            <tr>
              {["Assigned To", "Name", "Phone", "Type", "Address", "Next Check", "Frequency", "Email OK", "Active"].map((h) => (
                <th key={h} className={th}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map(({ c, a }) => {
              const ph = c.phone ?? c.homePhone;
              return (
                <tr key={a.id} className="bg-card even:bg-[#f6f9fc] hover:bg-[#eaf3fb] dark:even:bg-[#0e1729] dark:hover:bg-[#13203a]">
                  <td className={td}>Leo Falkovsky</td>
                  <td className={td}><Link href={`/contacts/${c.id}`} className="text-[#2f8ad8] hover:underline">{c.name}</Link></td>
                  <td className={`${td} whitespace-nowrap`}>{ph ? <a href={`tel:${ph.replace(/[^\d+]/g, "")}`} className="hover:text-[#2f8ad8]">{ph}</a> : null}</td>
                  <td className={td}>{type[a.area]}{a.area === "radius" ? ` ${a.radiusKm ?? 1} km` : ""}</td>
                  <td className={td}>
                    <span className="flex items-center gap-2">
                      <Link href={`/contacts/${c.id}#alerts`} className="text-[#2f8ad8] hover:underline">{a.address}</Link>
                      <a href={mapsUrl(a)} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded border border-[#b8c4d0] px-1.5 text-[11px] font-semibold text-[#1f3f63] hover:border-[#2f8ad8] dark:text-ink" title="Open in Google Maps">Map</a>
                      <a href={earthUrl(a)} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded border border-[#b8c4d0] px-1.5 text-[11px] font-semibold text-[#1f3f63] hover:border-[#2f8ad8] dark:text-ink" title="Open in Google Earth (3D)">Earth</a>
                    </span>
                  </td>
                  <td className={`${td} whitespace-nowrap`}>{next(a)}</td>
                  <td className={td}>{a.frequency === "weekly" ? "Weekly" : "Daily"}</td>
                  <td className={td}>{canEmail(c) ? <span className="text-[#2e7d32]">Yes</span> : c.email ? <span className="text-[#c77700]">Needs consent</span> : <span className="text-mut">No email</span>}</td>
                  <td className={td}>
                    <form action={toggleAlert}>
                      <input type="hidden" name="contactId" value={c.id} />
                      <input type="hidden" name="alertId" value={a.id} />
                      <button role="switch" aria-checked={a.active} aria-label={`Alerts for ${a.address}: ${a.active ? "on" : "off"}. Tap to change.`} className={`font-semibold hover:underline ${a.active ? "text-ink" : "text-[#d9534f]"}`}>
                        {a.active ? "Yes" : "No"}
                      </button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pages > 1 ? (
        <nav aria-label="Pages" className="mt-3 flex items-center gap-3 text-[13px]">
          {p > 1 ? <Link className="font-semibold text-[#2f8ad8] hover:underline" href={link({ page: String(p - 1) })}>Previous {PER_PAGE}</Link> : null}
          {p < pages ? <Link className="font-semibold text-[#2f8ad8] hover:underline" href={link({ page: String(p + 1) })}>Show {PER_PAGE} More</Link> : null}
        </nav>
      ) : null}
    </section>
  );
}

/** Homeowners who clicked "Get my free home evaluation" in an alert or value update: hot ones first. */
function EvaluationRequests({ rows }: { rows: { t: { id: string; notes?: string; createdAt: string }; c?: { id: string; name: string; phone?: string } }[] }) {
  if (!rows.length) return null;
  const hot = (n?: string) => !!n?.includes("(hot: call today)");
  const sorted = [...rows].sort((a, b) => Number(hot(b.t.notes)) - Number(hot(a.t.notes)));
  return (
    <section className="mb-8 rounded border border-acc bg-card p-4" aria-labelledby="eval-h">
      <h2 id="eval-h" className="text-lg">Evaluation requests <span className="text-mut">({rows.length})</span></h2>
      <p className="text-sm text-mut">They clicked for a free home evaluation. Prepare it and call within 48 hours.</p>
      <ul className="mt-3 grid gap-2">
        {sorted.map(({ t, c }) => (
          <li key={t.id} className="rounded border border-line p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              {c ? <Link href={`/contacts/${c.id}`} className="font-semibold text-acc">{c.name}</Link> : <b>Unknown contact</b>}
              <span className="text-xs text-mut">{hot(t.notes) && <b className="mr-2 text-[#b42318]">HOT</b>}{t.createdAt.slice(0, 10)}{c?.phone ? ` · ${c.phone}` : ""}</span>
            </div>
            <p className="mt-1 whitespace-pre-line text-sm text-mut">{t.notes}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
