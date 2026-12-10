"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { parseCsv, parseVcf, summarize, type ImportSummary } from "@/lib/import/vcard";

type Phase = "idle" | "reading" | "ready" | "importing" | "done";

export function ContactImport() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [source, setSource] = useState("Phone contacts");
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState({ added: 0, duplicates: 0, located: 0 });
  const [error, setError] = useState("");

  async function read(file: File) {
    setError("");
    setPhase("reading");
    try {
      // Read in the browser: photos and the rest of the file never leave this computer.
      const text = await file.text();
      const isVcf = /\.vcf$/i.test(file.name) || /^BEGIN:VCARD/im.test(text.slice(0, 2000));
      const all = isVcf ? parseVcf(text) : parseCsv(text);
      if (!all.length) throw new Error("No contacts found in that file. Use a .vcf or a .csv with a header row.");
      setSource(isVcf ? "Phone contacts" : "CSV import");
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
    const totals = { added: 0, duplicates: 0, located: 0 };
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
        A <b>.vcf</b> export from your iPhone or Mac Contacts, or a <b>.csv</b> from Gmail, Outlook, AgentLocator or another CRM. The file is read on this
        computer; only names, phones, emails and addresses are saved. Imported contacts never get automatic messages from Ava.
      </p>

      {phase === "idle" || phase === "reading" ? (
        <label className="btn btn-pri mt-4 cursor-pointer">
          {phase === "reading" ? "Reading…" : "Choose a file"}
          <input
            type="file"
            accept=".vcf,.csv,text/vcard,text/csv"
            className="sr-only"
            disabled={phase === "reading"}
            onChange={(e) => e.target.files?.[0] && read(e.target.files[0])}
          />
        </label>
      ) : null}

      {summary && (phase === "ready" || phase === "importing") ? (
        <div className="mt-4 grid gap-3">
          <p className="text-[15px]">
            Found <b>{summary.total.toLocaleString()}</b> cards. <b>{summary.usable.length.toLocaleString()}</b> are ready to import
            ({summary.withAddress.toLocaleString()} with an address, {summary.withHomeAddress.toLocaleString()} marked home). Skipped:{" "}
            {summary.skipped.noContactInfo} with no phone, email or address, {summary.skipped.noName} with no name, {summary.skipped.businessOnly} business-only cards,
            and {(summary.total - summary.usable.length - summary.skipped.noContactInfo - summary.skipped.noName - summary.skipped.businessOnly).toLocaleString()} duplicates.
          </p>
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
          {result.duplicates ? `, skipped ${result.duplicates.toLocaleString()} already in your CRM` : ""}. {result.located.toLocaleString()} are on the map for Street
          Match{result.located < result.added ? " (add a Geocodio key to place more of them by street address)" : ""}.{" "}
          <button className="text-acc underline" onClick={() => { setSummary(null); setPhase("idle"); }}>Import another file</button>
        </p>
      ) : null}
      {error ? <p role="alert" className="mt-3 text-bad">{error}</p> : null}
    </section>
  );
}
