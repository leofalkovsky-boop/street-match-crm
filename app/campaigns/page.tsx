import Link from "next/link";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { addAllStarters, addStarterCampaign, enrollByKind } from "@/lib/actions";
import { STARTERS } from "@/lib/campaigns";
import { leadKind } from "@/lib/drip-rules";
import { LEAD_KINDS, LEAD_KIND_LABELS, type LeadKind } from "@/lib/types";
import { Shell } from "@/components/Shell";

const LABEL = { email: "Email", text: "Text", call: "Call" } as const;
const KIND_TONE: Record<LeadKind, string> = {
  buyer: "bg-[#e3f2ea] text-[#1f7a4a]",
  seller: "bg-[#fde8dc] text-[#b4380a]",
  renter: "bg-[#e6edf7] text-[#1f4e79]",
  landlord: "bg-[#efe6f7] text-[#5b3a6b]",
};

export default async function CampaignsPage() {
  await connection();
  const store = getStore();
  const [campaigns, contacts] = await Promise.all([store.list("campaigns"), store.list("contacts")]);
  const have = new Set(campaigns.map((c) => c.name));
  const about = new Map(STARTERS.map((s) => [s.name, s.about]));
  // New leads of each kind who aren't on a drip yet.
  const waiting = Object.fromEntries(LEAD_KINDS.map((k) => [k, 0])) as Record<LeadKind, number>;
  for (const c of contacts) {
    const k = c.stage === "New lead" && !c.campaignId && !c.unsubscribedAt ? leadKind(c.leadType, c.stage) : undefined;
    if (k) waiting[k]++;
  }
  const live = process.env.LIVE_SENDING === "true";
  const missing = STARTERS.filter((s) => !have.has(s.name));

  return (
    <Shell active="/campaigns" title="Drip campaigns" sub="Emails, texts and calls spaced out over days and weeks, for buyers, sellers, renters and landlords.">
      <div className="mb-5 grid gap-3 rounded-xl border border-line bg-card p-4 text-[15px] sm:grid-cols-[minmax(0,1fr)_auto]">
        <div>
          <p>
            <b>How it works:</b> starting a drip puts each step on the lead&apos;s timeline. Steps marked <span className="pill !py-0">Auto</span> send themselves on weekdays from 10 am, only to people who agreed
            to hear from you (CASL), with your name, brokerage and an unsubscribe link. Other steps and all calls land on your Today list with the message written.
          </p>
          <p className="mt-1 text-mut">
            A drip stops by itself when the lead replies, unsubscribes or their deal goes firm.{" "}
            {live ? "Automatic sending is on." : "Automatic sending is in test mode for now: steps are logged as “test mode, not sent” until email and texting are connected."}
          </p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <Link href="/campaigns/new" className="btn btn-pri">New campaign</Link>
          {missing.length ? (
            <form action={addAllStarters}>
              <button className="btn">Add all {missing.length} ready-made drips</button>
            </form>
          ) : null}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-card">
        <table className="w-full min-w-[760px] border-collapse text-[14px]">
          <thead>
            <tr className="bg-[#f3f4f7] text-left text-[12px] text-[#3c4450] uppercase dark:bg-soft dark:text-ink">
              {["Campaign", "Starts for", "Steps", "Enrolled", ""].map((h) => (
                <th key={h} className="border-b border-line px-3 py-3 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {campaigns.map((k) => {
              const n = contacts.filter((c) => c.campaignId === k.id).length;
              const autos = k.steps.filter((s) => s.auto && s.channel !== "call").length;
              const last = k.steps.at(-1)?.day ?? 0;
              return (
                <tr key={k.id} className="align-top even:bg-[#f7f8fa] dark:even:bg-[#0e1729]">
                  <td className="border-b border-line px-3 py-3">
                    <Link href={`/campaigns/${k.id}`} className="text-[15px] font-semibold text-[#2f8ad8] hover:underline">{k.name}</Link>
                    {about.get(k.name) ? <div className="text-[13px] text-mut">{about.get(k.name)}</div> : null}
                  </td>
                  <td className="border-b border-line px-3 py-3">
                    {k.leadTypes?.length ? (
                      <div className="flex flex-wrap gap-1">
                        {k.leadTypes.map((t) => <span key={t} className={`rounded-full px-2 py-0.5 text-[12px] font-semibold ${KIND_TONE[t]}`}>New {LEAD_KIND_LABELS[t].toLowerCase()}</span>)}
                      </div>
                    ) : <span className="text-mut">When you start it</span>}
                    {k.leadTypes?.map((t) =>
                      waiting[t] ? (
                        <form key={t} action={enrollByKind} className="mt-1.5">
                          <input type="hidden" name="campaignId" value={k.id} />
                          <input type="hidden" name="kind" value={t} />
                          <button className="text-[13px] text-[#2f8ad8] hover:underline">Start for {waiting[t].toLocaleString()} {LEAD_KIND_LABELS[t].toLowerCase()} not on a drip</button>
                        </form>
                      ) : null,
                    )}
                  </td>
                  <td className="border-b border-line px-3 py-3">
                    <div className="mb-1 text-[13px] text-mut">{k.steps.length} steps over {last} days · {autos} automatic</div>
                    <div className="flex max-w-[30rem] flex-wrap gap-1">
                      {k.steps.map((s, i) => (
                        <span key={i} className={`rounded px-1.5 py-0.5 text-[12px] ${s.auto && s.channel !== "call" ? "bg-[#dfe9f5] text-[#1f4e79] dark:bg-[#1b2a44] dark:text-[#9cc3ee]" : "bg-soft text-ink"}`} title={s.subject || s.body.slice(0, 80)}>
                          Day {s.day} · {LABEL[s.channel]}{s.auto && s.channel !== "call" ? " · Auto" : ""}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="border-b border-line px-3 py-3">
                    {n ? <Link href={`/contacts?campaign=${k.id}`} className="font-semibold text-[#2f8ad8] hover:underline">{n.toLocaleString()}</Link> : <span className="text-mut">0</span>}
                  </td>
                  <td className="border-b border-line px-3 py-3 text-right">
                    <Link href={`/campaigns/${k.id}`} className="btn text-sm">Edit · enroll</Link>
                  </td>
                </tr>
              );
            })}
            {!campaigns.length ? (
              <tr><td colSpan={5} className="px-3 py-6 text-center text-mut">No drips yet. Add the ready-made ones to start.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {missing.length ? (
        <section className="mt-6 rounded-xl border border-dashed border-line p-4">
          <h2 className="text-xl">Ready-made drips</h2>
          <p className="text-sm text-mut">Add one, then edit the wording so it sounds like you. Nothing sends until you turn sending on.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {STARTERS.map((s, i) =>
              have.has(s.name) ? null : (
                <form key={s.name} action={addStarterCampaign} className="flex items-start justify-between gap-3 rounded-lg border border-line p-3">
                  <input type="hidden" name="index" value={i} />
                  <span>
                    <b>{s.name}</b>
                    <span className="block text-sm text-mut">{s.about}</span>
                  </span>
                  <button className="btn shrink-0 text-sm">Add</button>
                </form>
              ),
            )}
          </div>
        </section>
      ) : null}
    </Shell>
  );
}
