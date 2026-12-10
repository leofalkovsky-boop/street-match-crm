"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { enrollWithAddress } from "@/lib/alert-actions";
import { parseCsvRows } from "@/lib/import/vcard";

type Stats = { enrolled: number; active: number; sending: number; paused: number; noConsent: number; withAddressNotEnrolled: number };

/** Street Match alert totals, "enroll everyone with an address", and the AgentLocator Street Match import. */
export function AlertsPanel({ stats }: { stats: Stats }) {
  const router = useRouter();
  const [msg, enroll, pending] = useActionState(enrollWithAddress, null);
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
    <section className="card mb-8 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-2xl">Street Match alerts</h2>
        <Link href="/contacts?alerts=on" className="text-acc underline underline-offset-2">See enrolled contacts</Link>
      </div>
      <p className="mt-1 max-w-3xl text-[15px] text-mut">
        Enrolled homeowners hear when a home on their street (or within their radius, or in their building) is listed, sells or changes price. Alerts start once
        your MLS® feed is connected, and only go to people with email consent.
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [stats.enrolled, "homes enrolled"],
          [stats.sending, "ready to send (consent on file)"],
          [stats.noConsent, "waiting for email consent"],
          [stats.paused, "paused"],
        ].map(([n, l]) => (
          <div key={l as string} className="rounded-xl bg-soft p-3">
            <dt className="text-sm text-mut">{l}</dt>
            <dd className="font-serif text-3xl text-ink">{(n as number).toLocaleString()}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <form action={enroll}>
          <button className="btn btn-pri" disabled={pending || !stats.withAddressNotEnrolled}>
            {pending ? "Enrolling…" : `Enroll everyone with an address (${stats.withAddressNotEnrolled.toLocaleString()})`}
          </button>
        </form>
        <label className="btn cursor-pointer">
          Import AgentLocator Street Match list
          <input type="file" accept=".psv,.txt,.csv" className="sr-only" onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
        </label>
      </div>
      {msg ? <p role="status" className="mt-2 text-ok">{msg}</p> : null}
      {imp ? <p role="status" className="mt-2">{imp}</p> : null}
    </section>
  );
}
