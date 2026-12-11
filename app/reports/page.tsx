import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { daysSince, short, todayToronto } from "@/lib/dates";
import { Shell } from "@/components/Shell";
import { DEAL_STAGES, type Deal } from "@/lib/types";

const gci = (d: Deal) => ((d.price ?? 0) * d.commissionPct) / 100;

function Bars({ rows, fmt = (n: number) => String(n) }: { rows: [string, number, string?][]; fmt?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <div className="grid gap-1.5">
      {rows.map(([label, v, extra]) => (
        <div key={label} className="grid grid-cols-[9rem_minmax(0,1fr)_auto] items-center gap-3 text-sm">
          <span className="truncate">{label}</span>
          <div className="h-3 rounded-full bg-acc" style={{ width: `${Math.max(1, (v / max) * 100)}%` }} />
          <span className="whitespace-nowrap tabular-nums">{fmt(v)}{extra ? ` · ${extra}` : ""}</span>
        </div>
      ))}
    </div>
  );
}

export default async function ReportsPage() {
  await connection();
  const store = getStore();
  const [contacts, deals, activities, messages, convs] = await Promise.all([
    store.list("contacts"), store.list("deals"), store.list("activities", undefined, { columns: ["id", "contactId", "kind", "date", "createdAt"] }), store.list("messages"), store.list("conversations"),
  ]);
  const year = todayToronto().slice(0, 4);
  const active = deals.filter((d) => !["Closed", "Lost"].includes(d.stage));
  const closed = deals.filter((d) => d.stage === "Closed" && (d.closedAt ?? "").startsWith(year));
  const newContacts = contacts.filter((c) => daysSince(c.createdAt) <= 30 && !c.sample).length;

  // Lead sources: contacts → deals → closed → GCI
  const src = new Map<string, { n: number; deals: number; won: number; g: number }>();
  for (const c of contacts) {
    const k = c.source || "Other";
    const s = src.get(k) ?? { n: 0, deals: 0, won: 0, g: 0 };
    s.n++;
    src.set(k, s);
  }
  const contactSource = new Map(contacts.map((c) => [c.id, c.source || "Other"]));
  for (const d of deals) {
    const s = src.get(contactSource.get(d.contactId) ?? "Other");
    if (!s) continue;
    s.deals++;
    if (d.stage === "Closed") {
      s.won++;
      s.g += gci(d);
    }
  }
  const sources = [...src.entries()].sort((a, b) => b[1].g - a[1].g || b[1].deals - a[1].deals || b[1].n - a[1].n);

  // Activity in the last 30 days: logged activity + messages Leo sent.
  const kinds = new Map<string, number>();
  for (const a of activities) if (daysSince(a.date + "T12:00:00") <= 30) kinds.set(a.kind, (kinds.get(a.kind) ?? 0) + 1);
  const leoMsgs = messages.filter((m) => m.author === "leo" && daysSince(m.createdAt) <= 30).length;
  if (leoMsgs) kinds.set("Messages you sent", leoMsgs);

  // Ava
  const recent = convs.filter((c) => daysSince(c.createdAt) <= 30);
  const replied = recent.filter((c) => messages.some((m) => m.conversationId === c.id && m.direction === "in")).length;
  const handed = recent.filter((c) => c.handoffAt).length;
  const aiMsgs = messages.filter((m) => m.author === "ai" && daysSince(m.createdAt) <= 30).length;

  return (
    <Shell active="/reports" title="Reports" sub="Where your business comes from, and where it's going.">
      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [String(newContacts), "new contacts, last 30 days"],
          [short(active.reduce((a, d) => a + gci(d), 0)), "GCI in your pipeline"],
          [short(closed.reduce((a, d) => a + gci(d), 0)), `GCI closed in ${year}`],
          [String(closed.length), `deals closed in ${year}`],
        ].map(([n, l]) => (
          <div key={l} className="rounded-md bg-soft p-4">
            <div className="text-3xl font-semibold leading-none">{n}</div>
            <div className="mt-1 text-sm text-mut">{l}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-10 lg:grid-cols-2">
        <section>
          <h2 className="text-lg">Where your business comes from</h2>
          {sources.length ? (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full border-collapse text-[15px]">
                <thead>
                  <tr className="text-left text-sm text-mut">
                    {["Source", "Contacts", "Deals", "Closed", "GCI earned"].map((h) => <th key={h} className="border-b border-line px-2 py-2 font-semibold">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {sources.map(([k, v]) => (
                    <tr key={k}>
                      <td className="border-b border-line px-2 py-2 font-semibold">{k}</td>
                      <td className="border-b border-line px-2 py-2 tabular-nums">{v.n}</td>
                      <td className="border-b border-line px-2 py-2 tabular-nums">{v.deals}</td>
                      <td className="border-b border-line px-2 py-2 tabular-nums">{v.won}{v.n ? <span className="text-sm text-mut"> ({Math.round((v.won / v.n) * 100)}%)</span> : null}</td>
                      <td className="border-b border-line px-2 py-2 tabular-nums">{short(v.g)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="mt-2 text-mut">Add contacts to see where they come from.</p>}
        </section>

        <section className="grid content-start gap-8">
          <div>
            <h2 className="mb-3 text-2xl">Pipeline by stage</h2>
            <Bars rows={DEAL_STAGES.map((s) => {
              const list = deals.filter((d) => d.stage === s);
              return [s, list.length, short(list.reduce((a, d) => a + (d.price ?? 0), 0))] as [string, number, string];
            })} fmt={(n) => `${n} deal${n === 1 ? "" : "s"}`} />
          </div>
          <div>
            <h2 className="mb-3 text-2xl">Your activity, last 30 days</h2>
            {kinds.size ? <Bars rows={[...kinds.entries()].sort((a, b) => b[1] - a[1])} /> : <p className="text-mut">Nothing logged in the last 30 days.</p>}
          </div>
          <div>
            <h2 className="mb-2 text-2xl">Ava, last 30 days</h2>
            <p className="text-[15px]">
              Started <b>{recent.length}</b> conversation{recent.length === 1 ? "" : "s"}, sent <b>{aiMsgs}</b> message{aiMsgs === 1 ? "" : "s"}.{" "}
              <b>{replied}</b> lead{replied === 1 ? "" : "s"} replied, and <b>{handed}</b> {handed === 1 ? "was" : "were"} handed to you.
            </p>
          </div>
        </section>
      </div>
    </Shell>
  );
}
