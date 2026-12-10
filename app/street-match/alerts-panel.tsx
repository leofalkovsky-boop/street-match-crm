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

  const side = "block w-full rounded border border-[#9cc3e6] bg-gradient-to-b from-[#e9f4fc] to-[#b9daf2] px-3 py-1.5 text-center text-[13px] font-semibold text-[#1f3f63] hover:from-[#dcedfa] hover:to-[#a6cfee] disabled:opacity-60";
  return (
    <aside className="space-y-3 text-[13px]">
      <div className="rounded border border-[#d5dde6] bg-white px-3 py-4 text-center dark:bg-card">
        <div className="font-serif text-[26px] leading-none"><span className="italic text-[#2f8ad8]">Street</span><span className="font-bold tracking-tight text-[#1f3f63] dark:text-[#9cc3ee]">MATCH</span></div>
      </div>
      <div className="space-y-2 rounded border border-[#d5dde6] bg-white p-3 dark:bg-card">
        <p className="text-center font-bold tracking-wide text-[#2f8ad8] uppercase">Homes added: {stats.enrolled.toLocaleString()}</p>
        <Link href="/street-match?show=all#list" className={side}>Show All</Link>
        <Link href="/contacts?alerts=off" className={side} title="Open a contact and add a Street Match alert from their page">Add New</Link>
      </div>
      <div className="rounded border border-[#d5dde6] bg-white p-3 dark:bg-card">
        <h2 className="!font-sans text-[15px] font-bold">Alert status</h2>
        <dl className="mt-1.5 space-y-1">
          {[
            [stats.active, "Active"],
            [stats.sending, "Ready to send (consent)"],
            [stats.noConsent, "Waiting for consent"],
            [stats.paused, "Paused"],
          ].map(([n, l]) => (
            <div key={l as string} className="flex justify-between gap-2"><dt>{l}</dt><dd className="font-semibold tabular-nums">{(n as number).toLocaleString()}</dd></div>
          ))}
        </dl>
      </div>
      <div className="rounded border border-[#d5dde6] bg-white p-3 dark:bg-card">
        <h2 className="!font-sans text-[15px] font-bold">Email Settings</h2>
        <Link href="/emails" className="mt-1 block text-center font-semibold text-[#2f8ad8] hover:underline">Edit Email</Link>
      </div>
      <div className="space-y-2 rounded border border-[#d5dde6] bg-white p-3 dark:bg-card">
        <h2 className="!font-sans text-[15px] font-bold">Tools</h2>
        <form action={enroll}>
          <button className={side} disabled={pending || !stats.withAddressNotEnrolled}>
            {pending ? "Enrolling…" : `Enroll everyone with an address (${stats.withAddressNotEnrolled.toLocaleString()})`}
          </button>
        </form>
        {stats.unmapped ? (
          <form action={place}>
            <button className={side} disabled={placing}>{placing ? "Looking up addresses…" : `Place ${stats.unmapped.toLocaleString()} homes on the map`}</button>
          </form>
        ) : null}
        <label className={`${side} cursor-pointer`}>
          Import a Street Match list
          <input type="file" accept=".psv,.txt,.csv" className="sr-only" onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
        </label>
        {msg ? <p role="status" className="text-[#2e7d32]">{msg}</p> : null}
        {mapMsg ? <p role="status" className="text-[#2e7d32]">{mapMsg}</p> : null}
        {imp ? <p role="status">{imp}</p> : null}
      </div>
      <p className="px-1 text-[12px] text-mut">
        Homeowners hear when a home on their street, within their radius or in their building is listed, sells or changes price. Alerts start once your MLS® feed is connected, and only go to people with email consent.
      </p>
    </aside>
  );
}
