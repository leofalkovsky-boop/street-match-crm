"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function ConversationActions({
  id,
  aiStatus,
  optedOut,
  assistantName,
  canSimulate,
}: {
  id: string;
  aiStatus: string;
  optedOut: boolean;
  assistantName: string;
  canSimulate: boolean;
}) {
  const [leadText, setLeadText] = useState("");
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function act(body: object) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/conversations/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Something went wrong");
      setText("");
      setLeadText("");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-6 grid gap-3 border-t border-line pt-4">
      {optedOut ? (
        <p className="text-bad">This contact opted out. You can&apos;t message them from the CRM unless they text START.</p>
      ) : (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) act({ action: "reply", text });
          }}
        >
          <label htmlFor="reply" className="text-sm font-medium">
            Reply as yourself {aiStatus === "active" ? `(this pauses ${assistantName})` : ""}
          </label>
          <textarea id="reply" className="field min-h-24" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-pri" disabled={busy || !text.trim()}>Send</button>
            {aiStatus === "active" ? (
              <button type="button" className="btn" disabled={busy} onClick={() => act({ action: "takeover" })}>
                Take over (pause {assistantName})
              </button>
            ) : (
              <button type="button" className="btn" disabled={busy} onClick={() => act({ action: "handback" })}>
                Hand back to {assistantName}
              </button>
            )}
          </div>
        </form>
      )}
      {canSimulate && !optedOut ? (
        <form
          className="grid gap-2 rounded-xl border border-dashed border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (leadText.trim()) act({ action: "simulate", text: leadText });
          }}
        >
          <label htmlFor="as-lead" className="text-sm font-medium">Testing: reply as the lead</label>
          <div className="flex gap-2">
            <input id="as-lead" className="field" value={leadText} onChange={(e) => setLeadText(e.target.value)} placeholder="e.g. We want to buy in Barrie this spring" />
            <button className="btn" disabled={busy || !leadText.trim()}>Send as lead</button>
          </div>
        </form>
      ) : null}
      {error ? <p role="alert" className="text-bad">{error}</p> : null}
    </div>
  );
}
