import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { AiPill, ScorePill, Shell, channelName, when } from "@/components/Shell";
import { ConversationActions } from "./actions";

const LABELS: Record<string, string> = {
  intent: "Looking to",
  timeline: "Timeline",
  areas: "Areas",
  priceRange: "Price range",
  bedrooms: "Bedrooms",
  mustHaves: "Must-haves",
  preApproved: "Pre-approved",
  homeToSell: "Home to sell",
  bestContact: "Best way to reach",
};

export default async function ConversationPage({ params }: PageProps<"/inbox/[id]">) {
  await connection();
  const { id } = await params;
  const store = getStore();
  const conv = await store.get("conversations", id);
  if (!conv) notFound();
  const [contact, settings] = await Promise.all([store.get("contacts", conv.contactId), store.getSettings()]);
  if (!contact) notFound();
  const msgs = (await store.list("messages", { conversationId: id })).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const q = Object.entries(contact.qualification ?? {}).filter(([k, v]) => v && LABELS[k]);

  return (
    <Shell
      active="/inbox"
      title={contact.name || contact.phone || contact.email || "Lead"}
      sub={
        <span className="flex flex-wrap items-center gap-2">
          <ScorePill score={contact.score} />
          <AiPill status={conv.aiStatus} />
          <span>{channelName(conv.channel)}</span>
          {contact.source !== channelName(conv.channel) ? <span>· {contact.source}</span> : null}
          {contact.unsubscribedAt ? <span className="pill !bg-soft !text-bad">Opted out</span> : null}
        </span>
      }
    >
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section aria-label="Conversation">
          {conv.aiStatus === "handed_off" ? (
            <p className="mb-4 rounded-xl bg-[light-dark(#fde8dc,#3a1d0e)] p-4 text-bad">
              <b>{settings.assistantName} handed this to you:</b> {conv.handoffReason}. The assistant is paused here until you hand it back.
            </p>
          ) : null}
          <ol className="grid gap-3">
            {msgs.map((m) =>
              m.author === "system" ? (
                <li key={m.id} className="text-center text-sm text-mut">
                  {m.body} · {when(m.createdAt)}
                </li>
              ) : (
                <li key={m.id} className={`max-w-[85%] ${m.direction === "in" ? "justify-self-start" : "justify-self-end text-right"}`}>
                  <div
                    className={`whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-left ${
                      m.direction === "in" ? "bg-soft" : m.author === "leo" ? "bg-ink text-bg" : "bg-acc2"
                    }`}
                  >
                    {m.body}
                  </div>
                  <div className="mt-1 text-xs text-mut">
                    {m.direction === "in" ? contact.name.split(" ")[0] || "Lead" : m.author === "leo" ? "You" : settings.assistantName} · {when(m.createdAt)}
                    {m.status !== "sent" && m.status !== "received" ? ` · ${m.status}${m.statusNote ? `: ${m.statusNote}` : ""}` : ""}
                  </div>
                </li>
              ),
            )}
          </ol>
          <ConversationActions id={conv.id} aiStatus={conv.aiStatus} optedOut={!!contact.unsubscribedAt} assistantName={settings.assistantName} canSimulate={process.env.LIVE_SENDING !== "true" || contact.source === "Test form"} />
        </section>

        <aside className="grid content-start gap-6">
          <section>
            <h2 className="text-2xl">Contact</h2>
            <dl className="mt-2 grid gap-1 text-[15px]">
              {contact.phone ? <div><dt className="inline text-mut">Phone: </dt><dd className="inline"><a className="text-acc" href={`tel:${contact.phone}`}>{contact.phone}</a></dd></div> : null}
              {contact.email ? <div><dt className="inline text-mut">Email: </dt><dd className="inline break-all"><a className="text-acc" href={`mailto:${contact.email}`}>{contact.email}</a></dd></div> : null}
              {contact.address ? <div><dt className="inline text-mut">Address: </dt><dd className="inline">{contact.address} {contact.postal}</dd></div> : null}
              <div><dt className="inline text-mut">Consent: </dt><dd className="inline">texts {contact.consentSms ?? "none"}, email {contact.consentEmail ?? "none"}</dd></div>
            </dl>
            {contact.notes ? <p className="mt-2 whitespace-pre-wrap text-[15px] text-mut">{contact.notes}</p> : null}
          </section>
          <section>
            <h2 className="text-2xl">What {settings.assistantName} learned</h2>
            {q.length ? (
              <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[15px]">
                {q.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-mut">{LABELS[k]}</dt>
                    <dd>{String(v)}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-2 text-mut">Nothing yet.</p>
            )}
          </section>
        </aside>
      </div>
    </Shell>
  );
}
