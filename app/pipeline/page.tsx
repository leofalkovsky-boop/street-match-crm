import Link from "next/link";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { fmtDay, money, short, todayToronto } from "@/lib/dates";
import { Shell } from "@/components/Shell";
import { DEAL_DOCS, DEAL_STAGES, type Deal } from "@/lib/types";
import { StageSelect } from "./stage-select";

const HINT: Record<string, string> = { Appointment: "consult / listing appt", Active: "showing / listed", Conditional: "conditions pending" };
const gci = (d: Deal) => ((d.price ?? 0) * d.commissionPct) / 100;

export default async function PipelinePage({ searchParams }: PageProps<"/pipeline">) {
  await connection();
  const sp = await searchParams;
  const side = sp.side === "Buyer" || sp.side === "Seller" ? sp.side : "";
  const store = getStore();
  const [deals, contacts] = await Promise.all([store.list("deals"), store.list("contacts")]);
  const byContact = new Map(contacts.map((c) => [c.id, c]));
  const all = deals.filter((d) => !side || d.side === side);
  const active = all.filter((d) => d.stage !== "Closed" && d.stage !== "Lost");
  const year = todayToronto().slice(0, 4);
  const closedThisYear = all.filter((d) => d.stage === "Closed" && (d.closedAt ?? "").startsWith(year));
  const lost = all.filter((d) => d.stage === "Lost");
  const financed = all.filter((d) => d.side === "Buyer" && ["Approved", "Funded"].includes(d.mortgage)).length;
  const buyers = all.filter((d) => d.side === "Buyer").length;

  return (
    <Shell active="/pipeline" title="Pipeline" sub="Every deal from first conversation to closing.">
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [String(active.length), active.length === 1 ? "active deal" : "active deals"],
          [short(active.reduce((a, d) => a + (d.price ?? 0), 0)), "active deal volume"],
          [short(active.reduce((a, d) => a + gci(d), 0)), "expected commission (GCI)"],
          [short(closedThisYear.reduce((a, d) => a + gci(d), 0)), `closed GCI in ${year}`],
        ].map(([n, l]) => (
          <div key={l} className="rounded-2xl bg-soft p-4">
            <div className="font-serif text-4xl leading-none">{n}</div>
            <div className="mt-1 text-sm text-mut">{l}</div>
          </div>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Link href="/pipeline/new" className="btn btn-pri">New deal</Link>
        {["", "Buyer", "Seller"].map((s) => (
          <Link key={s} href={s ? `/pipeline?side=${s}` : "/pipeline"} aria-current={side === s ? "page" : undefined} className={`btn ${side === s ? "!border-ink !bg-ink !text-bg" : ""}`}>
            {s ? `${s}s` : "All deals"}
          </Link>
        ))}
        {buyers ? <span className="text-sm text-mut">You&apos;re financing {financed} of {buyers} buyer deals.</span> : null}
      </div>

      <div className="grid snap-x auto-cols-[minmax(250px,1fr)] grid-flow-col gap-3 overflow-x-auto pb-3">
        {DEAL_STAGES.map((stage) => {
          const list = all.filter((d) => d.stage === stage).sort((a, b) => (a.closeDate ?? "9").localeCompare(b.closeDate ?? "9"));
          return (
            <section key={stage} className="min-h-48 snap-start rounded-2xl bg-soft p-3" aria-label={stage}>
              <h2 className="mb-2 flex justify-between font-sans text-sm font-semibold">
                <span>
                  {stage}
                  {HINT[stage] ? <span className="font-normal text-mut"> · {HINT[stage]}</span> : null}
                </span>
                <span className="text-mut">{list.length}</span>
              </h2>
              {list.map((d) => {
                const c = byContact.get(d.contactId);
                const docs = DEAL_DOCS[d.side];
                const signed = docs.filter((n) => d.docs?.[n] === "Signed" || d.docs?.[n] === "Not needed").length;
                return (
                  <article key={d.id} className="mb-2.5 grid gap-1.5 rounded-xl border border-line bg-bg p-3">
                    <Link href={`/pipeline/${d.id}`} className="font-semibold text-acc">{c?.name ?? "No client"}</Link>
                    <div className="text-sm">{d.side} · {d.address || "address TBD"}</div>
                    <div className="text-sm text-mut">
                      {money(d.price) || "No price yet"} · GCI {short(gci(d))}
                      {d.closeDate ? ` · closes ${fmtDay(d.closeDate)}` : ""}
                    </div>
                    <div className={`text-sm ${signed === docs.length ? "text-ok" : "text-mut"}`}>{signed}/{docs.length} documents done</div>
                    {d.side === "Buyer" ? <div className="text-sm text-mut">Mortgage: {d.mortgage}</div> : null}
                    <StageSelect id={d.id} stage={d.stage} label={`Move ${c?.name ?? "deal"} to another stage`} />
                  </article>
                );
              })}
            </section>
          );
        })}
      </div>
      {lost.length ? (
        <p className="mt-3 text-sm text-mut">
          Lost: {lost.map((d, i) => (
            <span key={d.id}>{i ? ", " : ""}<Link href={`/pipeline/${d.id}`} className="text-acc">{byContact.get(d.contactId)?.name ?? d.address}</Link></span>
          ))}
        </p>
      ) : null}
      {!deals.length ? <p className="mt-4 text-mut">No deals yet. Start one with New deal, or from a contact&apos;s page.</p> : null}
    </Shell>
  );
}
