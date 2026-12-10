"use client";

import { useState } from "react";
import type { CampaignStep } from "@/lib/types";

const LABEL = { email: "Email", text: "Text", call: "Call" } as const;

export function StepsEditor({ initial }: { initial: CampaignStep[] }) {
  const [steps, setSteps] = useState<(CampaignStep & { key: number })[]>(() =>
    (initial.length ? initial : [{ day: 0, channel: "email", subject: "", body: "", auto: true } as CampaignStep]).map((s, i) => ({ ...s, key: i })),
  );
  const update = (key: number, patch: Partial<CampaignStep>) => setSteps((all) => all.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  return (
    <div className="grid gap-3">
      {steps.map((s, i) => (
        <fieldset key={s.key} className="grid gap-3 rounded-xl border border-line p-3">
          <legend className="px-1 text-sm font-semibold">Step {i + 1}</legend>
          <div className="grid gap-3 sm:grid-cols-[7rem_9rem_minmax(0,1fr)]">
            <label className="grid gap-1 text-sm font-medium">
              Day
              <input name="day" type="number" min={0} className="field" value={s.day} onChange={(e) => update(s.key, { day: Number(e.target.value) })} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Type
              <select name="channel" className="field" value={s.channel} onChange={(e) => update(s.key, { channel: e.target.value as CampaignStep["channel"] })}>
                {(["email", "text", "call"] as const).map((c) => <option key={c} value={c}>{LABEL[c]}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              {s.channel === "call" ? "Call purpose" : s.channel === "email" ? "Subject" : "Subject (not used for texts)"}
              <input name="subject" className="field" value={s.subject} onChange={(e) => update(s.key, { subject: e.target.value })} />
            </label>
          </div>
          <input type="hidden" name="auto" value={s.auto && s.channel !== "call" ? "1" : "0"} />
          {s.channel === "call" ? (
            <p className="text-sm text-mut">Calls go on your task list on the day.</p>
          ) : (
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" className="h-4 w-4" checked={!!s.auto} onChange={(e) => update(s.key, { auto: e.target.checked })} />
              Send automatically (weekdays from 10 am, only to people who agreed to {s.channel === "email" ? "emails" : "texts"})
              {!s.auto ? <span className="font-normal text-mut">: otherwise it&apos;s a reminder on your task list</span> : null}
            </label>
          )}
          <label className="grid gap-1 text-sm font-medium">
            {s.channel === "call" ? "Talking points" : "Message"}
            <textarea name="body" className="field min-h-24" value={s.body} onChange={(e) => update(s.key, { body: e.target.value })} />
          </label>
          <button type="button" className="btn justify-self-start text-sm" onClick={() => setSteps((all) => all.filter((x) => x.key !== s.key))} disabled={steps.length === 1}>
            Remove step
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        className="btn justify-self-start"
        onClick={() => setSteps((all) => [...all, { day: (all.at(-1)?.day ?? 0) + 3, channel: "email", subject: "", body: "", auto: true, key: Date.now() }])}
      >
        Add step
      </button>
    </div>
  );
}
