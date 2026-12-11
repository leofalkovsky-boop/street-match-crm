"use client";

import { useActionState, useEffect, useState } from "react";
import { bulkContacts, type BulkResult } from "@/lib/bulk-actions";
import { TASK_KINDS } from "@/lib/types";

const ACTIONS = [
  ["tag-add", "Add a tag"],
  ["tag-remove", "Remove a tag"],
  ["priority", "Set priority"],
  ["stage", "Change stage"],
  ["source", "Set source"],
  ["note", "Add a note"],
  ["task", "Create a task"],
  ["campaign", "Start a drip campaign"],
  ["stop-campaign", "Stop their campaign"],
  ["email", "Send a designed email"],
  ["text", "Send a text"],
  ["delete", "Delete contacts"],
] as const;

type Props = {
  total: number;
  query: string;
  campaigns: { id: string; name: string }[];
  emails: { id: string; name: string }[];
  tags: string[];
};

/** The bar above the contacts table. Row checkboxes belong to this form via form="bulk". */
export function BulkBar({ total, query, campaigns, emails, tags }: Props) {
  const [action, setAction] = useState<string>("tag-add");
  const [picked, setPicked] = useState(0);
  const [scope, setScope] = useState<"picked" | "all">("picked");
  const [state, run, pending] = useActionState<BulkResult | null, FormData>(async (prev, form) => {
    const r = await bulkContacts(prev, form);
    if (r.ok) {
      // Clear the ticks once an action has been applied.
      document.querySelectorAll<HTMLInputElement>('input[form="bulk"][type="checkbox"]').forEach((b) => (b.checked = false));
      setPicked(0);
      setScope("picked");
    }
    return r;
  }, null);

  useEffect(() => {
    const count = () => setPicked(document.querySelectorAll<HTMLInputElement>('input[name="ids"][form="bulk"]:checked').length);
    document.addEventListener("change", count);
    count();
    return () => document.removeEventListener("change", count);
  }, []);

  const n = scope === "all" ? total : picked;
  const idsParam = () =>
    scope === "all"
      ? `?${query}`
      : `?${new URLSearchParams([...document.querySelectorAll<HTMLInputElement>('input[name="ids"][form="bulk"]:checked')].map((b) => ["ids", b.value])).toString()}`;

  return (
    <form id="bulk" action={run} className="mb-3 rounded-md border border-line bg-soft p-3">
      <input type="hidden" name="scope" value={scope} />
      <input type="hidden" name="query" value={query} />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[15px] font-semibold">
          {scope === "all" ? `All ${total.toLocaleString()} matching` : `${picked} selected`}
        </span>
        {scope === "picked" && total > picked ? (
          <button type="button" className="text-sm text-acc underline" onClick={() => setScope("all")}>
            Select all {total.toLocaleString()} matching
          </button>
        ) : scope === "all" ? (
          <button type="button" className="text-sm text-acc underline" onClick={() => setScope("picked")}>
            Only the ticked ones
          </button>
        ) : null}
        <label className="sr-only" htmlFor="bulk-action">Action</label>
        <select id="bulk-action" name="action" className="field w-auto" value={action} onChange={(e) => setAction(e.target.value)}>
          {ACTIONS.map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
        <Value action={action} campaigns={campaigns} emails={emails} tags={tags} />
        <button className={`btn ${action === "delete" ? "" : "btn-pri"}`} disabled={pending || !n}>
          {pending ? "Working…" : `Apply to ${n.toLocaleString()}`}
        </button>
        <span className="inline-block mx-1 h-6 w-px bg-line max-sm:hidden" />
        <button type="button" className="btn" disabled={!n} onClick={() => window.open(`/api/contacts/export${idsParam()}`, "_blank")}>
          Export CSV
        </button>
        <button type="button" className="btn" disabled={!n} onClick={() => window.open(`/contacts/labels${idsParam()}`, "_blank")}>
          Print labels
        </button>
      </div>
      {action === "text" ? (
        <p className="mt-2 text-sm text-mut">
          Goes only to people who agreed to texts, between 9 am and 8 pm. Your name, brokerage and &ldquo;Reply STOP to opt out&rdquo; are added. Use {"{first}"} for their first name.
        </p>
      ) : null}
      {action === "email" ? <p className="mt-2 text-sm text-mut">Goes only to people with email consent who haven&apos;t unsubscribed.</p> : null}
      {state ? (
        <p role="status" className={`mt-2 text-[15px] ${state.ok ? "text-ok" : "text-bad"}`}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function Value({ action, campaigns, emails, tags }: { action: string; campaigns: Props["campaigns"]; emails: Props["emails"]; tags: string[] }) {
  const cls = "field w-auto min-w-[12rem]";
  switch (action) {
    case "tag-add":
    case "tag-remove":
      return (
        <>
          <input name="value" list="bulk-tags" required className={cls} placeholder="Tag, e.g. Investor" aria-label="Tag" maxLength={40} />
          <datalist id="bulk-tags">{tags.map((t) => <option key={t} value={t} />)}</datalist>
        </>
      );
    case "priority":
      return (
        <select name="value" className={cls} aria-label="Priority">
          <option value="1">1st priority</option>
          <option value="2">2nd priority</option>
          <option value="3">3rd priority</option>
          <option value="none">No priority</option>
        </select>
      );
    case "stage":
      return (
        <select name="value" className={cls} aria-label="Stage">
          {["New lead", "Active buyer", "Active seller", "Past client", "Sphere"].map((s) => <option key={s}>{s}</option>)}
        </select>
      );
    case "source":
      return <input name="value" required className={cls} placeholder="Source" aria-label="Source" maxLength={60} />;
    case "note":
      return <input name="value" required className={`${cls} sm:min-w-[22rem]`} placeholder="Note to add to each timeline" aria-label="Note" />;
    case "task":
      return (
        <>
          <input name="value" required className={cls} placeholder="Call {first} about spring market" aria-label="Task" maxLength={200} />
          <select name="kind" className="field w-auto" aria-label="Task type" defaultValue="Call">
            {TASK_KINDS.map((k) => <option key={k}>{k}</option>)}
          </select>
          <input name="due" type="date" className="field w-auto" aria-label="Due date" />
        </>
      );
    case "campaign":
      return campaigns.length ? (
        <select name="value" className={cls} aria-label="Campaign">
          {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      ) : (
        <span className="text-sm text-mut">Create a campaign first (Campaigns tab).</span>
      );
    case "email":
      return emails.length ? (
        <select name="value" className={cls} aria-label="Designed email">
          {emails.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      ) : (
        <span className="text-sm text-mut">Design an email first (Emails tab).</span>
      );
    case "text":
      return <input name="value" required className={`${cls} sm:min-w-[22rem]`} placeholder="Hi {first}, …" aria-label="Text message" maxLength={480} />;
    case "delete":
      return <input name="value" required className={cls} placeholder="Type DELETE to confirm" aria-label="Type DELETE to confirm" />;
    default:
      return null;
  }
}

/** Header checkbox: ticks every row on this page. */
export function SelectPage() {
  return (
    <input
      type="checkbox"
      form="bulk"
      aria-label="Select all on this page"
      className="h-4 w-4"
      onChange={(e) => {
        document.querySelectorAll<HTMLInputElement>('input[name="ids"][form="bulk"]').forEach((b) => (b.checked = e.target.checked));
        document.dispatchEvent(new Event("change"));
      }}
    />
  );
}
