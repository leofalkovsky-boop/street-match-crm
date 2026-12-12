import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { todayToronto } from "@/lib/dates";
import { contactFromEvaluationToken } from "@/lib/email/unsubscribe";
import { alertLeo, sendEmail } from "@/lib/channels";
import { EVAL_TASK_PREFIX, EVAL_TIMINGS, evalConfirmation, evalTaskNotes, evalTaskTitle, isHot, timingLabel } from "@/lib/evaluations";

/**
 * Public "free home evaluation" page, linked from Street Match alerts and value updates.
 * The visit only shows the page; the request is made by pressing the button, so email link scanners can't create fake requests.
 */
async function requestEvaluation(form: FormData) {
  "use server";
  const token = String(form.get("token") ?? "");
  const id = contactFromEvaluationToken(token);
  if (!id) return;
  const store = getStore();
  const c = await store.get("contacts", id);
  if (!c) return;
  const timing = EVAL_TIMINGS.some((t) => t.key === form.get("timing")) ? String(form.get("timing")) : "";
  const note = String(form.get("note") ?? "").trim().slice(0, 1000);
  const listingId = String(form.get("listing") ?? "");
  const listing = listingId ? await store.get("listings", listingId) : null;
  const s = await store.getSettings();
  const notes = evalTaskNotes(c, timing, note, listing);

  // One open request per person: a second click updates it instead of piling up tasks.
  const open = (await store.list("tasks", { contactId: id })).find((t) => !t.done && t.title.startsWith(EVAL_TASK_PREFIX));
  if (open) await store.update("tasks", open.id, { notes, due: todayToronto() });
  else await store.insert("tasks", { id: newId(), contactId: id, title: evalTaskTitle(c), kind: "Call", due: todayToronto(), notes, done: false, createdAt: nowIso() });

  await store.insert("activities", { id: newId(), contactId: id, kind: "Note", note: `Asked for a free home evaluation (${timingLabel(timing)})${note ? `: "${note}"` : ""}`, date: todayToronto(), createdAt: nowIso() });

  if (!open) {
    await alertLeo(s, `${isHot(timing) ? "HOT: " : ""}${c.name} asked for a home evaluation${c.address ? ` (${c.address})` : ""}. Timing: ${timingLabel(timing)}.`);
    if (c.email) {
      const m = evalConfirmation(c, s.agentName, s.agentTitle, s.brokerage, s.agentPhone);
      const r = await sendEmail(c.email, m.subject, m.body, s);
      await store.insert("activities", { id: newId(), contactId: id, kind: "Email", note: `${r.status === "simulated" ? "[Test mode, not sent] " : ""}Evaluation confirmation: ${m.subject}`, date: todayToronto(), createdAt: nowIso() });
    }
  }
  redirect(`/v/${token}?done=1`);
}

export default async function EvaluationPage({ params, searchParams }: PageProps<"/v/[token]">) {
  await connection();
  const { token } = await params;
  const sp = await searchParams;
  const id = contactFromEvaluationToken(token);
  const store = getStore();
  const contact = id ? await store.get("contacts", id) : null;
  const s = await store.getSettings();
  const first = contact?.name.split(/[\s&]/)[0] || "there";
  const listingId = typeof sp.l === "string" ? sp.l.slice(0, 100) : "";

  return (
    <main className="mx-auto grid min-h-screen max-w-md content-center gap-5 px-6 py-10">
      <p className="text-xs font-semibold uppercase tracking-wider text-acc">{s.agentName} · {s.agentTitle}</p>
      {!contact ? (
        <>
          <h1 className="text-3xl">This link isn&apos;t valid</h1>
          <p className="text-mut">Reply to the email you received and {s.agentName} will prepare your evaluation.</p>
        </>
      ) : sp.done ? (
        <>
          <h1 className="text-3xl">Thanks, {first}. It&apos;s on its way.</h1>
          <p className="text-mut">
            {s.agentName} will prepare your home evaluation{contact.address ? ` for ${contact.address}` : ""} from recent sales near you and be in touch within 48 hours.
          </p>
          {s.agentPhone && <p className="text-mut">Questions before then? Call or text {s.agentPhone}.</p>}
        </>
      ) : (
        <>
          <h1 className="text-3xl">Your free home evaluation, {first}</h1>
          <p className="text-mut">
            See what recent sales near you mean for {contact.address ? <strong>{contact.address}</strong> : "your home"}. {s.agentName} prepares it personally, free and with no obligation.
          </p>
          <form action={requestEvaluation} className="grid gap-4">
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="listing" value={listingId} />
            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">What has you curious? (optional)</legend>
              {EVAL_TIMINGS.map((t) => (
                <label key={t.key} className="flex items-center gap-2 text-sm">
                  <input type="radio" name="timing" value={t.key} /> {t.label}
                </label>
              ))}
            </fieldset>
            <label className="grid gap-1 text-sm font-medium">
              Anything we should know about the home? (optional)
              <textarea name="note" rows={3} maxLength={1000} className="field" placeholder="Renovations, an addition, a finished basement…" />
            </label>
            <button className="btn btn-pri">Yes, prepare my evaluation</button>
          </form>
          <p className="text-xs text-mut">An evaluation is an estimate based on recent sales, not an appraisal.</p>
        </>
      )}
    </main>
  );
}
