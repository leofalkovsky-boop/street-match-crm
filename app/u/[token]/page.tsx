import { connection } from "next/server";
import { redirect } from "next/navigation";
import { getStore } from "@/lib/db";
import { nowIso } from "@/lib/db/store";
import { contactFromToken } from "@/lib/email/unsubscribe";

/**
 * Public unsubscribe page (CASL: free, simple, effective immediately, no login).
 * One button press, not the visit itself, so email link scanners can't unsubscribe people by accident.
 */
async function unsubscribe(form: FormData) {
  "use server";
  const token = String(form.get("token") ?? "");
  const id = contactFromToken(token);
  if (!id) return;
  const store = getStore();
  const c = await store.get("contacts", id);
  if (c && !c.unsubscribedAt) {
    await store.update("contacts", id, { unsubscribedAt: nowIso(), consentEmail: "none", consentSms: "none" });
    for (const t of await store.list("tasks", { contactId: id })) if (t.campaignId && !t.done) await store.remove("tasks", t.id);
  }
  redirect(`/u/${token}`);
}

export default async function UnsubscribePage({ params }: PageProps<"/u/[token]">) {
  await connection();
  const { token } = await params;
  const id = contactFromToken(token);
  const store = getStore();
  const contact = id ? await store.get("contacts", id) : null;
  const s = await store.getSettings();

  return (
    <main className="mx-auto grid min-h-screen max-w-md content-center gap-4 px-6 text-center">
      {!contact ? (
        <>
          <h1 className="text-3xl">This link isn&apos;t valid</h1>
          <p className="text-mut">Reply to the email you received and ask to be removed; {s.agentName} will take care of it right away.</p>
        </>
      ) : contact.unsubscribedAt ? (
        <>
          <h1 className="text-3xl">You&apos;re unsubscribed</h1>
          <p className="text-mut">You won&apos;t get any more emails or texts from {s.agentName}. If that was a mistake, just reply to any earlier email.</p>
        </>
      ) : (
        <>
          <h1 className="text-3xl">Unsubscribe from {s.agentName}&apos;s emails?</h1>
          <p className="text-mut">You&apos;ll stop getting market updates, listings and other messages.</p>
          <form action={unsubscribe}>
            <input type="hidden" name="token" value={token} />
            <button className="btn btn-pri">Unsubscribe</button>
          </form>
        </>
      )}
    </main>
  );
}
