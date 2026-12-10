"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { parseCsv, parseRows, parseVcf, summarize, type ImportSummary } from "@/lib/import/vcard";
import { readSpreadsheet } from "@/lib/import/archive";

type Phase = "idle" | "reading" | "ready" | "importing" | "done";

export function ContactImport() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [source, setSource] = useState("Phone contacts");
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState({ added: 0, duplicates: 0, located: 0, tagged: 0 });
  const [error, setError] = useState("");

  async function read(file: File) {
    setError("");
    setPhase("reading");
    try {
      // Read in the browser: photos and the rest of the file never leave this computer.
      const bytes = new Uint8Array(await file.arrayBuffer());
      const sheet = readSpreadsheet(bytes);
      const text = sheet ? "" : new TextDecoder().decode(bytes);
      const isVcf = !sheet && (/\.vcf$/i.test(file.name) || /^BEGIN:VCARD/im.test(text.slice(0, 2000)));
      const all = sheet ? parseRows(sheet) : isVcf ? parseVcf(text) : parseCsv(text);
      if (!all.length) throw new Error("No contacts found in that file. Use a .vcf, .csv, .xlsx or a CRM export .zip with a header row.");
      const fromAgentLocator = /agentlocator|lead ?export/i.test(file.name) || all.some((c) => c.pipeline || c.leadType);
      const fromLinkedIn = /connections/i.test(file.name) || all.some((c) => c.profileUrl?.includes("linkedin.com"));
      const fromBoldTrail = /boldtrail|kvcore/i.test(file.name);
      setSource(isVcf ? "Phone contacts" : fromLinkedIn ? "LinkedIn" : fromBoldTrail ? "BoldTrail" : fromAgentLocator ? "AgentLocator" : "CSV import");
      setSummary(summarize(all));
      setPhase("ready");
    } catch (e) {
      setError((e as Error).message);
      setPhase("idle");
    }
  }

  async function upload() {
    if (!summary) return;
    setPhase("importing");
    setError("");
    const totals = { added: 0, duplicates: 0, located: 0, tagged: 0 };
    const rows = summary.usable;
    try {
      for (let i = 0; i < rows.length; i += 250) {
        const res = await fetch("/api/contacts/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source, contacts: rows.slice(i, i + 250) }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Import failed");
        totals.added += data.added;
        totals.duplicates += data.duplicates;
        totals.located += data.located;
        totals.tagged += data.tagged ?? 0;
        setProgress(Math.min(rows.length, i + 250));
      }
      setResult(totals);
      setPhase("done");
      router.refresh();
    } catch (e) {
      setError(`${(e as Error).message}. ${totals.added} contacts were added before it stopped; running the import again skips them.`);
      setPhase("ready");
    }
  }

  return (
    <section className="mb-8 rounded-2xl border border-line p-5">
      <h2 className="text-2xl">Import contacts</h2>
      <p className="mt-1 text-[15px] text-mut">
        A <b>.vcf</b> export from your iPhone or Mac Contacts, a <b>.csv</b> or <b>.xlsx</b> from Gmail, Outlook or another CRM, or the <b>.zip</b> AgentLocator
        exports (no need to unzip it). The file is read on this computer. Lead source, type, tags and notes history come across too. Imported contacts never
        get automatic messages from Ava.
      </p>

      {phase === "idle" || phase === "reading" ? (
        <label className="btn btn-pri mt-4 cursor-pointer">
          {phase === "reading" ? "Reading…" : "Choose a file"}
          <input
            type="file"
            accept=".vcf,.csv,.xlsx,.zip,text/vcard,text/csv"
            className="sr-only"
            disabled={phase === "reading"}
            onChange={(e) => e.target.files?.[0] && read(e.target.files[0])}
          />
        </label>
      ) : null}

      {summary && (phase === "ready" || phase === "importing") ? (
        <div className="mt-4 grid gap-3">
          <p className="text-[15px]">
            {source === "AgentLocator" ? <><b>AgentLocator export.</b>{" "}</> : null}
            Found <b>{summary.total.toLocaleString()}</b> {source === "Phone contacts" ? "cards" : "rows"}. <b>{summary.usable.length.toLocaleString()}</b> are ready to import
            ({summary.withAddress.toLocaleString()} with an address, {summary.withHomeAddress.toLocaleString()} marked home). Skipped:{" "}
            {summary.skipped.noContactInfo} with no phone, email or address, {summary.skipped.noName} with no name, {summary.skipped.businessOnly} business-only cards,
            and {(summary.total - summary.usable.length - summary.skipped.noContactInfo - summary.skipped.noName - summary.skipped.businessOnly).toLocaleString()} duplicates.
          </p>
          <label className="block max-w-sm text-[15px]">
            <span className="font-semibold">Tag these contacts as</span>
            <input className="field mt-1" value={source} maxLength={40} onChange={(e) => setSource(e.target.value)} />
            <span className="text-sm text-mut">The platform they came from, so you can filter and email by it later.</span>
          </label>
          {phase === "importing" ? (
            <div>
              <div className="h-3 overflow-hidden rounded-full bg-soft" role="progressbar" aria-valuemin={0} aria-valuemax={summary.usable.length} aria-valuenow={progress}>
                <div className="h-full bg-acc transition-[width]" style={{ width: `${(progress / summary.usable.length) * 100}%` }} />
              </div>
              <p className="mt-1 text-sm text-mut">{progress.toLocaleString()} of {summary.usable.length.toLocaleString()}…</p>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-pri" onClick={upload}>Import {summary.usable.length.toLocaleString()} contacts</button>
              <button className="btn" onClick={() => { setSummary(null); setPhase("idle"); }}>Cancel</button>
            </div>
          )}
        </div>
      ) : null}

      {phase === "done" ? (
        <p className="mt-4 text-[15px]">
          <b className="text-ok">Done.</b> Added {result.added.toLocaleString()} contacts
          {result.duplicates ? `, skipped ${result.duplicates.toLocaleString()} already in your CRM` : ""}
          {result.tagged ? ` (${result.tagged.toLocaleString()} of them now also carry the "${source}" tag)` : ""}. Every imported contact is tagged &ldquo;{source}&rdquo;. {result.located.toLocaleString()} are on the map for Street
          Match{result.located < result.added ? " (add a Geocodio key to place more of them by street address)" : ""}.{" "}
          <button className="text-acc underline" onClick={() => { setSummary(null); setPhase("idle"); }}>Import another file</button>
        </p>
      ) : null}
      {error ? <p role="alert" className="mt-3 text-bad">{error}</p> : null}
    </section>
  );
}
