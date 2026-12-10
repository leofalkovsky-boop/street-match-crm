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

const money = (n?: number) => (n ? "$" + Math.round(n).toLocaleString("en-CA") : "");

export default async function StreetMatchPage({ searchParams }: PageProps<"/street-match">) {
  await connection();
  const sp = await searchParams;
  const store = getStore();
  const [listings, contacts, settings] = await Promise.all([store.list("listings", { status: "active" }), store.list("contacts"), store.getSettings()]);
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
    <Shell active="/street-match" title="Street Match" sub="Contacts who live near a new listing: your best reason to call today.">
      <AlertsPanel stats={stats} />
      <section className="mb-8">
        <HomesMap
          homes={enrolled
            .filter(({ a }) => a.lat != null && a.lng != null)
            .map(({ c, a }) => ({ id: a.id, contactId: c.id, name: c.name, address: a.address, lat: a.lat!, lng: a.lng!, active: a.active, consent: canEmail(c) }))}
        />
      </section>
      <AlertList rows={enrolled} q={typeof sp.q === "string" ? sp.q : ""} page={Number(sp.page) || 1} show={typeof sp.show === "string" ? sp.show : "all"} />
      {!selected ? (
        <div className="rounded-2xl border border-dashed border-line p-8 text-center">
          <h2 className="text-2xl">No listings yet</h2>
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
                  className={`block max-w-60 shrink-0 rounded-xl border px-3.5 py-2.5 ${l.id === selected.id ? "border-acc ring-1 ring-acc" : "border-line"}`}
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
            <div className="font-serif text-5xl leading-none">{hits.length}</div>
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
  const next = (a: import("@/lib/types").HomeAlert) => {
    if (!a.active) return "Paused";
    if (!a.lastSentAt) return "Next run";
    const d = new Date(new Date(a.lastSentAt).getTime() + (a.frequency === "weekly" ? 7 : 1) * 86_400_000);
    return d.toLocaleDateString("en-CA", { month: "short", day: "numeric", timeZone: "America/Toronto" });
  };
  const link = (extra: Record<string, string>) => `/street-match?${new URLSearchParams({ ...(q ? { q } : {}), show, ...extra }).toString()}#list`;
  const type = { street: "Street", radius: "Radius", building: "Building" } as const;
  return (
    <section id="list" className="mb-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-2xl">Current Street Match list</h2>
        <form action="/street-match#list" className="flex flex-wrap gap-2" role="search">
          <label htmlFor="sm-q" className="sr-only">Search the Street Match list</label>
          <input id="sm-q" name="q" defaultValue={q} placeholder="Name, phone or address" className="field w-auto" />
          <select name="show" defaultValue={show} aria-label="Show" className="field w-auto">
            <option value="all">All homes</option>
            <option value="on">Active</option>
            <option value="paused">Paused</option>
            <option value="ready">Ready to send</option>
            <option value="consent">Has email, needs consent</option>
            <option value="noemail">No email yet</option>
          </select>
          <button className="btn">Search</button>
        </form>
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-mut">{list.length.toLocaleString()} home{list.length === 1 ? "" : "s"}{pages > 1 ? `, page ${p} of ${pages}` : ""}</p>
        <form action={confirmCallTasks} className="flex items-center gap-2">
          {shown.map(({ c, a }) => (a.active && !canEmail(c) ? <input key={a.id} type="hidden" name="contactId" value={c.id} /> : null))}
          <button className="btn text-sm" title="Adds a call task for each person on this page who hasn't agreed to emails yet">
            Call to confirm alerts ({new Set(shown.filter(({ c, a }) => a.active && !canEmail(c)).map(({ c }) => c.id)).size})
          </button>
        </form>
      </div>
      <div className="card mt-3 overflow-x-auto">
        <table className="w-full min-w-[860px] border-collapse text-[15px]">
          <thead>
            <tr className="text-left text-sm text-mut">
              {["Name", "Phone", "Type", "Address", "Next check", "Frequency", "Email consent", "Active"].map((h) => (
                <th key={h} className="border-b border-line px-3 py-2.5 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map(({ c, a }) => (
              <tr key={a.id}>
                <td className="border-b border-line px-3 py-2">
                  <span className="flex items-center gap-2.5">
                    <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-navy text-[12px] font-semibold text-gold">
                      {c.name.split(/[\s&]+/).filter((w) => /^[A-Za-z]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("")}
                    </span>
                    <Link href={`/contacts/${c.id}`} className="font-semibold text-acc">{c.name}</Link>
                  </span>
                </td>
                <td className="border-b border-line px-3 py-2 whitespace-nowrap">{c.phone ?? c.homePhone ? <a href={`tel:${(c.phone ?? c.homePhone)!.replace(/[^\d+]/g, "")}`} className="text-acc">{c.phone ?? c.homePhone}</a> : <span className="text-mut">–</span>}</td>
                <td className="border-b border-line px-3 py-2"><span className="pill !bg-soft !text-ink">{type[a.area]}{a.area === "radius" ? ` ${a.radiusKm ?? 1} km` : ""}</span></td>
                <td className="border-b border-line px-3 py-2">{a.address}</td>
                <td className="border-b border-line px-3 py-2 whitespace-nowrap">{next(a)}</td>
                <td className="border-b border-line px-3 py-2">{a.frequency === "weekly" ? "Weekly" : "Daily"}</td>
                <td className="border-b border-line px-3 py-2">
                  {canEmail(c) ? <span className="pill !bg-[light-dark(#dff3e8,#123524)] !text-ok">Yes</span> : c.email ? <span className="pill">Needs consent</span> : <span className="text-sm text-mut">No email</span>}
                </td>
                <td className="border-b border-line px-3 py-2">
                  <form action={toggleAlert}>
                    <input type="hidden" name="contactId" value={c.id} />
                    <input type="hidden" name="alertId" value={a.id} />
                    <button
                      role="switch"
                      aria-checked={a.active}
                      aria-label={`Alerts for ${a.address}`}
                      className={`relative inline-flex h-7 w-12 cursor-pointer items-center rounded-full transition-colors ${a.active ? "bg-gold" : "bg-line"}`}
                    >
                      <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${a.active ? "translate-x-6" : "translate-x-1"}`} />
                    </button>
                  </form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 ? (
        <nav aria-label="Pages" className="mt-3 flex items-center gap-2">
          {p > 1 ? <Link className="btn" href={link({ page: String(p - 1) })}>Previous</Link> : null}
          {p < pages ? <Link className="btn" href={link({ page: String(p + 1) })}>Next 100</Link> : null}
        </nav>
      ) : null}
    </section>
  );
}
