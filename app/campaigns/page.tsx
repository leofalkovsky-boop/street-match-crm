import Link from "next/link";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { addStarterCampaign } from "@/lib/actions";
import { STARTERS } from "@/lib/campaigns";
import { Shell } from "@/components/Shell";

const LABEL = { email: "Email", text: "Text", call: "Call" } as const;

export default async function CampaignsPage() {
  await connection();
  const store = getStore();
  const [campaigns, contacts] = await Promise.all([store.list("campaigns"), store.list("contacts")]);
  const have = new Set(campaigns.map((c) => c.name));
  return (
    <Shell active="/campaigns" title="Campaigns" sub="A series of emails, texts and calls, spaced out over days, so nobody falls through the cracks.">
      <p className="mb-5 max-w-3xl text-mut">
        Enrolling someone puts every step on your Today list with the message already written. Tap to send it from your phone or email. Fully automatic sending switches on once email and texting are connected.
      </p>
      <div className="mb-6">
        <Link href="/campaigns/new" className="btn btn-pri">New campaign</Link>
      </div>
      <div className="grid gap-3">
        {campaigns.map((k) => {
          const n = contacts.filter((c) => c.campaignId === k.id).length;
          return (
            <article key={k.id} className="grid gap-2 rounded-2xl border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-2xl">{k.name}</h2>
                <Link href={`/campaigns/${k.id}`} className="btn">Open · enroll contacts</Link>
              </div>
              <div className="flex flex-wrap gap-1.5">{k.steps.map((s, i) => <span key={i} className="pill">Day {s.day} · {LABEL[s.channel]}</span>)}</div>
              <p className="text-sm text-mut">{n} contact{n === 1 ? "" : "s"} enrolled</p>
            </article>
          );
        })}
        {STARTERS.some((s) => !have.has(s.name)) ? (
          <section className="rounded-2xl border border-dashed border-line p-4">
            <h2 className="text-xl">Ready-made campaigns</h2>
            <p className="text-sm text-mut">Add one, then edit the wording so it sounds like you.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {STARTERS.map((s, i) =>
                have.has(s.name) ? null : (
                  <form key={s.name} action={addStarterCampaign}>
                    <input type="hidden" name="index" value={i} />
                    <button className="btn">Add “{s.name}”</button>
                  </form>
                ),
              )}
            </div>
          </section>
        ) : null}
      </div>
    </Shell>
  );
}
