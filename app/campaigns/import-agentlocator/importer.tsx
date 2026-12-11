"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const AL = "https://crmv2.agentlocator.ca";
type Result = { name: string; steps: number; emails: number; texts: number; calls: number; startsFor?: string; updated: boolean };

/** Receives AgentLocator campaigns from an AgentLocator tab (window.postMessage) and saves them as drips. */
export function CampaignImporter() {
  const [status, setStatus] = useState("Waiting for campaigns from AgentLocator…");
  const [results, setResults] = useState<Result[] | null>(null);

  useEffect(() => {
    async function onMsg(e: MessageEvent) {
      if (e.origin !== AL || e.data?.type !== "al-campaigns" || !Array.isArray(e.data.campaigns)) return;
      e.source?.postMessage({ type: "al-campaigns-received" }, { targetOrigin: e.origin });
      setStatus(`Saving ${e.data.campaigns.length} campaigns…`);
      try {
        const r = await fetch("/api/campaigns/import-agentlocator", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ campaigns: e.data.campaigns }) });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
        setResults(j.results);
        setStatus(`Done: ${j.imported} campaigns copied.`);
        e.source?.postMessage({ type: "al-campaigns-done", imported: j.imported }, { targetOrigin: e.origin });
      } catch (err) {
        setStatus(`Couldn't save: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    window.addEventListener("message", onMsg);
    window.opener?.postMessage({ type: "al-campaigns-ready" }, AL);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  return (
    <div className="card p-5">
      <p className="font-medium">{status}</p>
      {results && (
        <>
          <table className="mt-4 w-full text-sm">
            <thead className="text-left text-xs uppercase text-mut">
              <tr><th className="py-1">Campaign</th><th>Emails</th><th>Texts</th><th>Calls / tasks</th><th>Starts automatically for</th></tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.name} className="border-t border-line">
                  <td className="py-1.5">{r.name}{r.updated && <span className="ml-2 text-xs text-mut">(updated)</span>}</td>
                  <td>{r.emails}</td><td>{r.texts}</td><td>{r.calls}</td><td>{r.startsFor ? `New ${r.startsFor} leads` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Link href="/campaigns" className="btn btn-pri mt-4 inline-block">See your campaigns</Link>
        </>
      )}
    </div>
  );
}
