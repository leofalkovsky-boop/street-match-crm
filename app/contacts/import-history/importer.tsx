"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { toHistory, type HistoryLead, type Lookup, type RawLead } from "@/lib/import/agentlocator-history";

const SQL = `alter table activities
  add column if not exists at timestamptz,
  add column if not exists source text,
  add column if not exists external_id text,
  add column if not exists meta jsonb;
create unique index if not exists activities_external_id_idx on activities (external_id) where external_id is not null;
alter table contacts
  add column if not exists property_views jsonb,
  add column if not exists last_active_at timestamptz;`;

type Totals = { matched: number; created: number; added: number; skipped: number; views: number };

/** Reads the export file in the browser and sends it in small batches, so a large file never hits upload limits. */
export function HistoryImport() {
  const [status, setStatus] = useState<"idle" | "running" | "done" | "error" | "migrate">("idle");
  const [msg, setMsg] = useState("");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [totals, setTotals] = useState<Totals | null>(null);

  async function run(file: File) {
    setStatus("running");
    setMsg("Reading the file…");
    setTotals(null);
    let data: { lookup?: Lookup; leads?: RawLead[] };
    try {
      data = JSON.parse(await file.text());
    } catch {
      setStatus("error");
      setMsg("That file isn't an AgentLocator history export (it couldn't be read as JSON).");
      return;
    }
    await importData(data);
  }

  async function importData(data: { lookup?: Lookup; leads?: RawLead[] }) {
    try {
      await importAll(data);
    } catch (err) {
      setStatus("error");
      setMsg(`Something went wrong: ${err instanceof Error ? err.message : String(err)}. Run it again; finished leads are skipped.`);
    }
  }

  async function importAll(data: { lookup?: Lookup; leads?: RawLead[] }) {
    setStatus("running");
    setTotals(null);
    const lookup = data.lookup ?? {};
    // One unusual lead never stops the rest.
    let failed = 0;
    const leads = (data.leads ?? [])
      .map((l) => {
        try {
          return toHistory(l, lookup);
        } catch (err) {
          failed++;
          console.error("[import] couldn't read lead", l?.guid, err);
          return null;
        }
      })
      .filter((l): l is HistoryLead => !!l);
    if (failed) setMsg(`${failed} leads couldn't be read and were skipped.`);
    if (!leads.length) {
      setStatus("error");
      setMsg("No leads found in that file.");
      return;
    }
    const sum: Totals = { matched: 0, created: 0, added: 0, skipped: 0, views: 0 };
    setProgress({ done: 0, total: leads.length });
    // Batches of up to 25 leads or ~2 MB, whichever comes first.
    let i = 0;
    while (i < leads.length) {
      const batch: HistoryLead[] = [];
      let size = 0;
      while (i < leads.length && batch.length < 25) {
        const s = JSON.stringify(leads[i]).length;
        if (batch.length && size + s > 2_000_000) break;
        batch.push(leads[i]);
        size += s;
        i++;
      }
      let res: Response | null = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          res = await fetch("/api/contacts/import-history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leads: batch }) });
          if (res.status < 500) break;
        } catch {
          res = null;
        }
        await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
      }
      const out = res ? await res.json().catch(() => ({})) : {};
      if (!res || !res.ok) {
        if (out.error === "needs-migration") {
          setStatus("migrate");
          return;
        }
        setStatus("error");
        setMsg(`Stopped after ${i - batch.length} of ${leads.length} leads: ${out.error ?? "couldn't reach the CRM"}. Run it again; finished leads are skipped.`);
        return;
      }
      for (const k of Object.keys(sum) as (keyof Totals)[]) sum[k] += out[k] ?? 0;
      setTotals({ ...sum });
      setProgress({ done: i, total: leads.length });
    }
    setStatus("done");
  }

  // The export can also be handed over directly from an AgentLocator tab this page was opened from.
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== "https://crmv2.agentlocator.ca" || e.data?.type !== "al-history" || !e.data.payload) return;
      e.source?.postMessage({ type: "al-history-received" }, { targetOrigin: e.origin });
      void importData(e.data.payload);
    };
    window.addEventListener("message", onMsg);
    window.opener?.postMessage({ type: "al-history-ready" }, "https://crmv2.agentlocator.ca");
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <div className="grid max-w-2xl gap-4">
      <div className="panel grid gap-3">
        <p className="text-[15px]">
          Choose the <b>AgentLocator history export</b> (a <code>.json</code> file). Each lead is matched to the contact already here by AgentLocator id, email,
          phone or name; anyone missing is added. Running it again is safe: nothing is duplicated, no messages are sent and nobody&apos;s consent changes.
        </p>
        <label className="grid gap-1 text-sm font-medium">
          Export file
          <input type="file" accept=".json,application/json" disabled={status === "running"} onChange={(e) => e.target.files?.[0] && run(e.target.files[0])} className="text-[15px]" />
        </label>
      </div>

      {status === "running" || status === "done" ? (
        <div className="panel grid gap-2" aria-live="polite">
          <div className="h-2 overflow-hidden rounded bg-soft">
            <div className="h-full bg-acc transition-[width]" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-[14px]">
            {status === "done" ? "Done. " : msg || "Importing… "}
            {progress.done.toLocaleString()} of {progress.total.toLocaleString()} leads
          </p>
          {totals ? (
            <ul className="grid gap-0.5 text-[14px] text-mut">
              <li>{totals.matched.toLocaleString()} matched to contacts already here, {totals.created.toLocaleString()} new contacts added</li>
              <li>{totals.added.toLocaleString()} timeline entries added{totals.skipped ? `, ${totals.skipped.toLocaleString()} already imported` : ""}</li>
              <li>{totals.views.toLocaleString()} viewed homes recorded</li>
            </ul>
          ) : null}
          {status === "done" ? <Link href="/contacts" className="text-acc">Go to leads</Link> : null}
        </div>
      ) : null}

      {status === "error" ? <p className="panel text-bad">{msg}</p> : null}

      {status === "migrate" ? (
        <div className="panel grid gap-2">
          <p className="text-[15px]">
            <b>One-time database update needed.</b> In Supabase, open <b>SQL Editor → New query</b>, paste this, press <b>Run</b>, then choose the file again.
          </p>
          <pre className="overflow-x-auto rounded bg-soft p-3 text-[12px]">{SQL}</pre>
          <button type="button" className="btn justify-self-start" onClick={() => navigator.clipboard.writeText(SQL)}>Copy SQL</button>
        </div>
      ) : null}
    </div>
  );
}
