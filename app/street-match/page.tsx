import Link from "next/link";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { matchContacts } from "@/lib/street-match";
import { Shell } from "@/components/Shell";
import { MatchMap } from "./map";
import { AlertsPanel } from "./alerts-panel";
import { canEmail } from "@/lib/email/send";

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
