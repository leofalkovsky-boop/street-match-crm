"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { enrollWithAddress, placeOnMap } from "@/lib/alert-actions";
import { parseCsvRows } from "@/lib/import/vcard";

type Stats = { unmapped: number; enrolled: number; active: number; sending: number; paused: number; noConsent: number; withAddressNotEnrolled: number };

/** Street Match alert totals, "enroll everyone with an address", and the AgentLocator Street Match import. */
export function AlertsPanel({ stats }: { stats: Stats }) {
  const router = useRouter();
  const [msg, enroll, pending] = useActionState(enrollWithAddress, null);
  const [mapMsg, place, placing] = useActionState(placeOnMap, null);
  const [imp, setImp] = useState("");

  async function importFile(file: File) {
    setImp("Reading…");
    const text = await file.text();
    // AgentLocator copy: id|name|phone|type|address|frequency|Y/N  (or the same columns as a CSV with a header)
    const rows = text.includes("|") ? text.trim().split(/\r?\n/).map((l) => l.split("|")) : parseCsvRows(text).slice(1);
    const entries = rows
      .filter((r) => r.length >= 7 && r[4]?.replace(/[\s,]/g, "").length > 3)
      .map((r) => ({
        externalId: r[0].trim() || undefined,
        name: r[1].trim() || "Homeowner",
        phone: r[2].trim() || undefined,
        area: /radius/i.test(r[3]) ? "radius" : /condo|building/i.test(r[3]) ? "building" : "street",
        address: r[4].trim(),
        frequency: /week/i.test(r[5]) ? "weekly" : "daily",
        active: /^y/i.test(r[6].trim()),
      }));
    const total = { created: 0, matched: 0, skipped: 0 };
    for (let i = 0; i < entries.length; i += 100) {
      setImp(`Importing ${Math.min(entries.length, i + 100)} of ${entries.length}…`);
      const res = await fetch("/api/street-match/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ source: "AgentLocator", entries: entries.slice(i, i + 100) }) });
      const d = await res.json();
      if (!res.ok) return setImp(`Stopped: ${d.error ?? res.status}. Running it again skips what's already in.`);
      total.created += d.created;
      total.matched += d.matched;
      total.skipped += d.skipped;
    }
    setImp(`Done: ${entries.length} homes. ${total.matched} added to existing contacts, ${total.created} new contacts${total.skipped ? `, ${total.skipped} already there` : ""}.`);
    router.refresh();
  }

  return (
    <section className="mb-8 overflow-hidden rounded-2xl bg-navy p-6 text-[#e9e4d6] shadow-sm sm:p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="!text-white text-3xl">Street Match alerts</h2>
        <Link href="/contacts?alerts=on" className="text-gold underline underline-offset-2">See enrolled contacts</Link>
      </div>
      <p className="mt-2 max-w-3xl text-[15px] text-[#c9cfda]">
        Enrolled homeowners hear when a home on their street (or within their radius, or in their building) is listed, sells or changes price. Alerts start once
        your MLS® feed is connected, and only go to people with email consent.
      </p>
      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [stats.enrolled, "homes enrolled"],
          [stats.sending, "ready to send (consent on file)"],
          [stats.noConsent, "waiting for email consent"],
          [stats.paused, "paused"],
        ].map(([n, l]) => (
          <div key={l as string} className="flex flex-col-reverse rounded-xl border border-white/10 bg-white/5 p-4">
            <dt className="mt-1 text-sm text-[#c9cfda]">{l}</dt>
            <dd className="font-serif text-4xl text-gold">{(n as number).toLocaleString()}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <form action={enroll}>
          <button className="btn btn-pri" disabled={pending || !stats.withAddressNotEnrolled}>
            {pending ? "Enrolling…" : `Enroll everyone with an address (${stats.withAddressNotEnrolled.toLocaleString()})`}
          </button>
        </form>
        {stats.unmapped ? (
          <form action={place}>
            <button className="btn !border-white/20 !bg-transparent !text-[#e9e4d6] hover:!border-gold" disabled={placing}>
              {placing ? "Looking up addresses…" : `Place ${stats.unmapped.toLocaleString()} homes on the map`}
            </button>
          </form>
        ) : null}
        <label className="btn cursor-pointer !border-white/20 !bg-transparent !text-[#e9e4d6] hover:!border-gold">
          Import a Street Match list
          <input type="file" accept=".psv,.txt,.csv" className="sr-only" onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
        </label>
      </div>
      {msg ? <p role="status" className="mt-3 text-gold">{msg}</p> : null}
      {mapMsg ? <p role="status" className="mt-3 text-gold">{mapMsg}</p> : null}
      {imp ? <p role="status" className="mt-3">{imp}</p> : null}
    </section>
  );
}
