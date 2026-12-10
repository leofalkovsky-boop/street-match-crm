"use client";

import { useMemo, useState, useTransition } from "react";
import { deleteEmailDesign, duplicateEmailDesign, saveEmailDesign, sendEmailTest, sendEmailToContacts, writeEmailForMe } from "@/lib/actions";
import { renderEmail, type RenderContext } from "@/lib/email/render";
import type { EmailBlock, EmailDesign, Settings } from "@/lib/types";

type Recipient = { id: string; name: string; email: string; stage: string; ok: boolean; why: string };

const NAMES: Record<EmailBlock["type"], string> = {
  header: "Header",
  heading: "Heading",
  text: "Text",
  image: "Image",
  button: "Button",
  listing: "Listing",
  stats: "Market stats",
  divider: "Divider",
};

const uid = () => Math.random().toString(36).slice(2, 10);

function blank(type: EmailBlock["type"]): EmailBlock {
  switch (type) {
    case "header": return { type, id: uid(), showPhoto: true };
    case "heading": return { type, id: uid(), text: "" };
    case "text": return { type, id: uid(), text: "" };
    case "image": return { type, id: uid(), url: "", alt: "" };
    case "button": return { type, id: uid(), label: "Learn more", url: "https://leofalkovsky.com" };
    case "listing": return { type, id: uid(), listingId: "" };
    case "stats": return { type, id: uid(), items: [{ label: "", value: "" }, { label: "", value: "" }, { label: "", value: "" }] };
    case "divider": return { type, id: uid() };
  }
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="grid gap-1 text-sm font-medium">{label}{children}</label>;
}

export function EmailEditor({
  design,
  settings,
  listings,
  listingOptions,
  recipients,
  live,
  aiReady,
}: {
  design: EmailDesign;
  settings: Settings;
  listings: RenderContext["listings"];
  listingOptions: { id: string; label: string }[];
  recipients: Recipient[];
  live: boolean;
  aiReady: boolean;
}) {
  const [name, setName] = useState(design.name);
  const [subject, setSubject] = useState(design.subject);
  const [preheader, setPreheader] = useState(design.preheader);
  const [blocks, setBlocks] = useState<EmailBlock[]>(design.blocks);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState("");
  const [width, setWidth] = useState<"desktop" | "phone">("desktop");
  const [brief, setBrief] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [stage, setStage] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();

  const touch = () => { setDirty(true); setMsg(""); };
  const set = (id: string, patch: Partial<EmailBlock>) => { setBlocks((all) => all.map((b) => (b.id === id ? ({ ...b, ...patch } as EmailBlock) : b))); touch(); };
  const move = (i: number, d: number) => { setBlocks((all) => { const a = [...all]; const [x] = a.splice(i, 1); a.splice(Math.max(0, Math.min(a.length, i + d)), 0, x); return a; }); touch(); };

  const html = useMemo(
    () => renderEmail({ subject, preheader, blocks }, { settings, listings, recipient: { name: "Sarah Chen", address: "12 Sample Cres" }, unsubscribeUrl: "#" }).html,
    [subject, preheader, blocks, settings, listings],
  );

  const save = () =>
    start(async () => {
      const r = await saveEmailDesign(design.id, { name, subject, preheader, blocks });
      if ("error" in r && r.error) setMsg(r.error);
      else { setDirty(false); setMsg("Saved."); }
    });

  const write = () =>
    start(async () => {
      const r = await writeEmailForMe(brief);
      if (r.error || !r.draft) { setMsg(r.error ?? "Couldn't draft that."); return; }
      const d = r.draft;
      setSubject(d.subject);
      setPreheader(d.preheader);
      setBlocks((all) => {
        let a = [...all];
        const h = a.find((b) => b.type === "heading");
        if (h) a = a.map((b) => (b.id === h.id ? { ...b, text: d.heading } : b));
        else a.splice(1, 0, { type: "heading", id: uid(), text: d.heading });
        const t = a.find((b) => b.type === "text");
        if (t) a = a.map((b) => (b.id === t.id ? { ...b, text: d.body } : b));
        else a.push({ type: "text", id: uid(), text: d.body });
        if (d.buttonLabel) a = a.map((b) => (b.type === "button" ? { ...b, label: d.buttonLabel! } : b));
        return a;
      });
      touch();
      setMsg("Drafted. Check every [placeholder] and fact before sending.");
    });

  const okRecipients = recipients.filter((r) => r.ok && (!stage || r.stage === stage));
  const stages = [...new Set(recipients.map((r) => r.stage))];
  const placeholders = (subject + JSON.stringify(blocks)).match(/\[[^\]]{2,40}\]/g)?.length ?? 0;

  const sendTest = () =>
    start(async () => {
      if (dirty) await saveEmailDesign(design.id, { name, subject, preheader, blocks });
      setDirty(false);
      const r = await sendEmailTest(design.id);
      setMsg(r.status === "sent" ? `Test sent to ${settings.agentEmail}.` : "Test mode: email sending isn't connected yet, so nothing was sent. The preview shows exactly what it will look like.");
    });

  const send = () => {
    if (!confirm) { setConfirm(true); return; }
    start(async () => {
      if (dirty) await saveEmailDesign(design.id, { name, subject, preheader, blocks });
      setDirty(false);
      const r = await sendEmailToContacts(design.id, [...picked]);
      setConfirm(false);
      if ("error" in r) { setMsg(String(r.error)); return; }
      setPicked(new Set());
      setMsg(
        r.sent
          ? `Sent to ${r.sent}.${r.skipped ? ` Skipped ${r.skipped} without consent.` : ""}`
          : `Test mode: logged ${r.simulated} on their timelines but nothing was emailed. Sending switches on with Resend.`,
      );
    });
  };

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section className="grid content-start gap-5">
        <div className="sticky top-0 z-10 -mx-1 flex flex-wrap items-center gap-2 bg-bg px-1 py-2">
          <button className="btn btn-pri" onClick={save} disabled={pending || !dirty}>{dirty ? "Save" : "Saved"}</button>
          <span role="status" className="text-sm text-mut">{msg}</span>
        </div>

        <Field label="Email name (only you see this)"><input className="field" value={name} onChange={(e) => { setName(e.target.value); touch(); }} /></Field>
        <Field label="Subject line"><input className="field" value={subject} onChange={(e) => { setSubject(e.target.value); touch(); }} placeholder="e.g. Your December Barrie market update" /></Field>
        <Field label="Preview text (shows after the subject in the inbox)"><input className="field" value={preheader} onChange={(e) => { setPreheader(e.target.value); touch(); }} /></Field>
        <p className="-mt-2 text-sm text-mut">Use {"{first}"} for the reader&apos;s first name, {"{address}"} for their address. Wrap words in **double stars** for bold.</p>

        <details className="rounded-xl border border-line p-3">
          <summary className="cursor-pointer font-semibold">Write it for me</summary>
          <div className="mt-3 grid gap-2">
            <Field label="What's the email about?">
              <textarea className="field min-h-16" value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="e.g. December market update for past clients: prices steady, more listings, good time to check your home's value" />
            </Field>
            <button className="btn justify-self-start" onClick={write} disabled={pending || !brief.trim() || !aiReady}>Draft the words</button>
            {!aiReady ? <p className="text-sm text-mut">Available once your Anthropic API key is connected.</p> : null}
          </div>
        </details>

        <div className="grid gap-3">
          {blocks.map((b, i) => (
            <fieldset key={b.id} className="grid gap-3 rounded-xl border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <legend className="font-semibold">{NAMES[b.type]}</legend>
                <div className="flex gap-1">
                  <button type="button" className="btn !min-h-9 !px-3 text-sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${NAMES[b.type]} up`}>↑</button>
                  <button type="button" className="btn !min-h-9 !px-3 text-sm" onClick={() => move(i, 1)} disabled={i === blocks.length - 1} aria-label={`Move ${NAMES[b.type]} down`}>↓</button>
                  <button type="button" className="btn !min-h-9 !px-3 text-sm" onClick={() => { setBlocks((a) => a.filter((x) => x.id !== b.id)); touch(); }} aria-label={`Remove ${NAMES[b.type]}`}>Remove</button>
                </div>
              </div>
              {b.type === "header" ? (
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-5" checked={b.showPhoto} onChange={(e) => set(b.id, { showPhoto: e.target.checked })} /> Show my headshot{!settings.headshotUrl ? " (add one in settings)" : ""}</label>
              ) : null}
              {b.type === "heading" ? <Field label="Heading"><input className="field" value={b.text} onChange={(e) => set(b.id, { text: e.target.value })} /></Field> : null}
              {b.type === "text" ? <Field label="Text"><textarea className="field min-h-32" value={b.text} onChange={(e) => set(b.id, { text: e.target.value })} /></Field> : null}
              {b.type === "image" ? (
                <>
                  <Field label="Image link (https://…)"><input className="field" value={b.url} onChange={(e) => set(b.id, { url: e.target.value })} placeholder="Paste a link to the photo" /></Field>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Describe the image"><input className="field" value={b.alt} onChange={(e) => set(b.id, { alt: e.target.value })} /></Field>
                    <Field label="Link when clicked (optional)"><input className="field" value={b.link ?? ""} onChange={(e) => set(b.id, { link: e.target.value || undefined })} /></Field>
                  </div>
                </>
              ) : null}
              {b.type === "button" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Button text"><input className="field" value={b.label} onChange={(e) => set(b.id, { label: e.target.value })} /></Field>
                  <Field label="Link"><input className="field" value={b.url} onChange={(e) => set(b.id, { url: e.target.value })} /></Field>
                </div>
              ) : null}
              {b.type === "listing" ? (
                <>
                  <Field label="Listing">
                    <select className="field" value={b.listingId} onChange={(e) => set(b.id, { listingId: e.target.value })}>
                      <option value="">Choose a listing</option>
                      {listingOptions.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                    </select>
                  </Field>
                  <Field label="A line about it (optional)"><input className="field" value={b.note ?? ""} onChange={(e) => set(b.id, { note: e.target.value })} /></Field>
                </>
              ) : null}
              {b.type === "stats" ? (
                <div className="grid gap-2 sm:grid-cols-3">
                  {b.items.map((it, j) => (
                    <div key={j} className="grid gap-1">
                      <input className="field" aria-label={`Stat ${j + 1} number`} placeholder="$865K" value={it.value} onChange={(e) => set(b.id, { items: b.items.map((x, k) => (k === j ? { ...x, value: e.target.value } : x)) })} />
                      <input className="field" aria-label={`Stat ${j + 1} label`} placeholder="Average price" value={it.label} onChange={(e) => set(b.id, { items: b.items.map((x, k) => (k === j ? { ...x, label: e.target.value } : x)) })} />
                    </div>
                  ))}
                </div>
              ) : null}
            </fieldset>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5" aria-label="Add a block">
          {(Object.keys(NAMES) as EmailBlock["type"][]).map((t) => (
            <button key={t} type="button" className="btn !min-h-9 text-sm" onClick={() => { setBlocks((a) => [...a, blank(t)]); touch(); }}>+ {NAMES[t]}</button>
          ))}
        </div>

        <section className="mt-4 grid gap-3 rounded-2xl border border-line p-4">
          <h2 className="text-2xl">Send</h2>
          {placeholders ? <p className="text-bad">There {placeholders === 1 ? "is" : "are"} still {placeholders} [placeholder]{placeholders === 1 ? "" : "s"} to fill in.</p> : null}
          {!settings.mailingAddress ? <p className="text-bad">Add your mailing address in email settings before sending (CASL).</p> : null}
          {!live ? <p className="text-sm text-mut">Test mode: email sending isn&apos;t connected yet. Sends are logged on each contact&apos;s timeline but nobody receives anything.</p> : null}
          <button className="btn justify-self-start" onClick={sendTest} disabled={pending}>Send a test to me</button>
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="stage" className="text-sm font-medium">Show</label>
            <select id="stage" className="field !w-auto" value={stage} onChange={(e) => setStage(e.target.value)}>
              <option value="">Everyone with consent</option>
              {stages.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <button type="button" className="btn !min-h-9 text-sm" onClick={() => setPicked(new Set(okRecipients.map((r) => r.id)))}>Select all {okRecipients.length}</button>
            <button type="button" className="btn !min-h-9 text-sm" onClick={() => setPicked(new Set())}>Clear</button>
          </div>
          <div className="grid max-h-72 gap-0.5 overflow-auto rounded-xl border border-line p-2">
            {recipients.filter((r) => !stage || r.stage === stage).map((r) => (
              <label key={r.id} className={`flex min-h-10 items-center gap-3 px-1 text-[15px] ${r.ok ? "" : "text-mut"}`}>
                <input
                  type="checkbox"
                  className="size-5"
                  disabled={!r.ok}
                  checked={picked.has(r.id)}
                  onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; })}
                />
                <span>{r.name} <span className="text-sm text-mut">{r.email}{r.why ? ` · ${r.why}` : ""}</span></span>
              </label>
            ))}
            {!recipients.length ? <p className="p-2 text-mut">No contacts with an email address yet.</p> : null}
          </div>
          <p className="text-sm text-mut">Only contacts who agreed to hear from you (or have a recent business relationship) can be selected. Mark consent on a contact&apos;s page.</p>
          <button className="btn btn-pri justify-self-start" onClick={send} disabled={pending || !picked.size || !subject.trim() || !settings.mailingAddress}>
            {confirm ? `Yes, send to ${picked.size} ${picked.size === 1 ? "person" : "people"}` : `Send to ${picked.size} selected`}
          </button>
        </section>

        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          <form action={duplicateEmailDesign}><input type="hidden" name="id" value={design.id} /><button className="btn">Duplicate</button></form>
          <form action={deleteEmailDesign}><input type="hidden" name="id" value={design.id} /><button className="btn text-bad">Delete</button></form>
        </div>
      </section>

      <section className="xl:sticky xl:top-4 xl:self-start">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="text-2xl">Preview</h2>
          <div className="flex gap-1" role="group" aria-label="Preview width">
            {(["desktop", "phone"] as const).map((w) => (
              <button key={w} type="button" aria-pressed={width === w} className={`btn !min-h-9 text-sm ${width === w ? "!border-ink !bg-ink !text-bg" : ""}`} onClick={() => setWidth(w)}>
                {w === "desktop" ? "Desktop" : "Phone"}
              </button>
            ))}
          </div>
        </div>
        <div className="rounded-2xl bg-soft p-3">
          <div className="mb-2 rounded-lg bg-bg px-3 py-2 text-sm">
            <b>{subject || "(no subject)"}</b> <span className="text-mut">· {preheader}</span>
          </div>
          <iframe
            title="Email preview"
            srcDoc={html}
            sandbox=""
            className="mx-auto block h-[760px] rounded-lg border-0 bg-white"
            style={{ width: width === "phone" ? 375 : "100%" }}
          />
        </div>
        <p className="mt-2 text-sm text-mut">Shown with a sample name, Sarah. Each person sees their own name and address.</p>
      </section>
    </div>
  );
}
