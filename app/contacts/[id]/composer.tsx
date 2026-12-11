"use client";

import { useRef, useState } from "react";
import { logActivity } from "@/lib/actions";
import { CALL_OUTCOMES } from "@/lib/types";

type Tab = "note" | "call" | "email" | "sms";

/**
 * AgentLocator-style composer at the top of the lead profile:
 * Create Note · Log Call · Send Email · Send SMS, one box, Clear / Save.
 */
export function Composer({
  contactId,
  email,
  phone,
  smsConversation,
  optedOut,
  today,
}: {
  contactId: string;
  email?: string;
  phone?: string;
  smsConversation?: string;
  optedOut?: boolean;
  today: string;
}) {
  const [tab, setTab] = useState<Tab>("note");
  const [text, setText] = useState("");
  const [subject, setSubject] = useState("");
  const [error, setError] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const tel = phone?.replace(/[^\d+]/g, "");

  const tabs: [Tab, string, string][] = [
    ["note", "Create Note", "M5 4h14v16H5zM8 9h8M8 13h8M8 17h5"],
    ["call", "Log Call", "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1Z"],
    ["email", "Send Email", "M3 6h18v12H3zM3 6l9 7 9-7"],
    ["sms", "Send SMS", "M4 5h16v11H9l-5 4z"],
  ];

  // Email and SMS open the phone's own Mail / Messages app, then log what was sent on the timeline.
  const openAndLog = () => {
    if (!text.trim()) return;
    if (tab === "email" && email) {
      window.location.href = `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
    } else if (tab === "sms" && tel) {
      window.location.href = `sms:${tel}${/iPhone|iPad|Mac/.test(navigator.userAgent) ? "&" : "?"}body=${encodeURIComponent(text)}`;
    }
    form.current?.requestSubmit();
  };

  const kind = tab === "note" ? "Note" : tab === "call" ? "Call" : tab === "email" ? "Email" : "Text";
  const cantSend = (tab === "email" && !email) || (tab === "sms" && !tel) || ((tab === "email" || tab === "sms") && optedOut);

  return (
    <div className="panel !p-0">
      <div role="tablist" aria-label="Add to this lead" className="flex gap-1 overflow-x-auto border-b border-line px-3">
        {tabs.map(([k, label, d]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className="ptab" onClick={() => setTab(k)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true"><path d={d} /></svg>
            {label}
          </button>
        ))}
      </div>
      <form
        ref={form}
        action={async (fd) => {
          setError(false);
          try {
            await logActivity(fd);
            setText("");
            setSubject("");
          } catch {
            setError(true);
          }
        }}
        className="grid gap-2 p-3"
      >
        <input type="hidden" name="contactId" value={contactId} />
        <input type="hidden" name="kind" value={kind} />
        <input type="hidden" name="date" value={today} />
        {tab === "call" ? (
          <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-[14px]">
            <legend className="sr-only">Call outcome</legend>
            {CALL_OUTCOMES.map((o, i) => (
              <label key={o} className="flex min-h-8 items-center gap-1.5">
                <input type="radio" name="outcome" value={o} defaultChecked={i === 0} /> {o}
              </label>
            ))}
            {tel ? <a href={`tel:${tel}`} className="ml-auto text-acc underline-offset-2 hover:underline">Call {phone}</a> : null}
          </fieldset>
        ) : null}
        {tab === "email" ? (
          <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" aria-label="Subject" className="field !min-h-10 text-[15px]" />
        ) : null}
        {tab === "sms" && smsConversation ? (
          <p className="text-[13px] text-mut">
            Ava is texting this lead. To send from your business number, <a className="text-acc underline" href={`/inbox/${smsConversation}`}>reply in the conversation</a>.
          </p>
        ) : null}
        <label className="sr-only" htmlFor="composer-text">Message</label>
        <textarea
          id="composer-text"
          name="note"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={tab === "call" ? "What did you talk about? (optional)" : "Type here..."}
          className="field min-h-24 resize-y text-[15px]"
        />
        {error ? (
          <p className="text-[13px] text-bad">
            Couldn&apos;t save: this page is out of date after an update. <button type="button" className="underline" onClick={() => location.reload()}>Reload</button> (your text will need retyping).
          </p>
        ) : null}
        {cantSend ? (
          <p className="text-[13px] text-bad">{optedOut ? "This lead opted out of messages." : tab === "email" ? "No email address on file." : "No mobile number on file."}</p>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {tab === "note" || tab === "call" ? (
            <>
              <label className="mr-auto flex items-center gap-1.5 text-[13px] text-mut">
                Follow up on <input type="date" name="followUp" className="field !min-h-8 !w-auto !py-0 text-[13px]" />
              </label>
              <label className="flex items-center gap-1.5 text-[13px] text-mut"><input type="checkbox" name="pinned" /> Pin</label>
            </>
          ) : null}
          <button type="button" className="btn" onClick={() => { setText(""); setSubject(""); }}>Clear</button>
          {tab === "email" || tab === "sms" ? (
            <button type="button" className="btn btn-pri" disabled={!text.trim() || !!cantSend} onClick={openAndLog}>
              {tab === "email" ? "Open in Mail" : "Open in Messages"}
            </button>
          ) : (
            <button className="btn btn-pri" disabled={tab === "note" && !text.trim()}>Save</button>
          )}
        </div>
      </form>
    </div>
  );
}
