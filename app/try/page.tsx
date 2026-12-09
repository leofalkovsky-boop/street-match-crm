import Script from "next/script";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { createLead } from "@/lib/leads";
import { Shell } from "@/components/Shell";

async function simulateLead(form: FormData) {
  "use server";
  const channel = form.get("channel") === "sms" ? "sms" : "email";
  const name = String(form.get("name") || "Test Lead").slice(0, 120);
  const { conversationId } = await createLead(
    {
      name,
      email: channel === "email" ? String(form.get("email") || "test@example.com") : undefined,
      phone: channel === "sms" ? String(form.get("phone") || "705-555-0100") : undefined,
      message: String(form.get("message") || "").slice(0, 500),
      source: "Test form",
      consent: channel === "sms",
    },
    channel,
  );
  redirect(conversationId ? `/inbox/${conversationId}?test=1` : "/");
}

export default async function TryPage() {
  await connection();
  const s = await getStore().getSettings();
  const live = process.env.LIVE_SENDING === "true";
  return (
    <Shell active="/try" title={`Try ${s.assistantName}`} sub="Test the assistant the way a lead would meet it.">
      {live ? (
        <p className="mb-6 rounded-xl bg-[light-dark(#fde8dc,#3a1d0e)] p-4 text-bad">
          Live sending is ON. Test leads below will really be texted or emailed, so use your own number or email.
        </p>
      ) : (
        <p className="mb-6 rounded-xl bg-soft p-4">Test mode: nothing is sent to anyone. Replies appear in the Inbox only.</p>
      )}
      <div className="grid gap-10 lg:grid-cols-2">
        <section>
          <h2 className="text-2xl">1. Website chat</h2>
          <p className="mt-2 text-mut">
            Click <b>Chat with us</b> at the bottom right, exactly as a visitor on your website would. Then watch the conversation appear in the Inbox.
          </p>
          <p className="mt-3 text-sm text-mut">
            Try: &quot;We&apos;re thinking of buying in Barrie&quot;, then answer {s.assistantName}&apos;s questions. Ask &quot;Can we see the house on Sample Way?&quot; to see a handoff to you.
          </p>
        </section>
        <section>
          <h2 className="text-2xl">2. A website form lead</h2>
          <p className="mt-2 text-mut">Pretend someone filled in a form. {s.assistantName} sends the first message, and you can reply as the lead from the conversation page.</p>
          <form action={simulateLead} className="mt-4 grid gap-3">
            <label className="grid gap-1 text-sm font-medium">Name<input name="name" className="field" defaultValue="Test Lead" /></label>
            <label className="grid gap-1 text-sm font-medium">
              Reach them by
              <select name="channel" className="field" defaultValue="email">
                <option value="email">Email</option>
                <option value="sms">Text message</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">Email<input name="email" type="email" className="field" defaultValue="test@example.com" /></label>
            <label className="grid gap-1 text-sm font-medium">Mobile<input name="phone" className="field" defaultValue="705-555-0100" /></label>
            <label className="grid gap-1 text-sm font-medium">Their message<textarea name="message" className="field min-h-20" defaultValue="Hi, I'd like to know more about homes in Barrie." /></label>
            <button className="btn btn-pri justify-self-start">Create test lead</button>
          </form>
        </section>
      </div>
      <Script src="/widget.js" data-name={s.assistantName} data-agent={s.agentName} strategy="afterInteractive" />
    </Shell>
  );
}
