import Link from "next/link";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { AiPill, ScorePill, Shell, channelName, when } from "@/components/Shell";

export default async function Inbox({ searchParams }: { searchParams: Promise<{ started?: string }> }) {
  await connection();
  const store = getStore();
  const [convs, contacts, messages, settings] = await Promise.all([
    store.list("conversations"),
    store.list("contacts"),
    store.list("messages"),
    store.getSettings(),
  ]);
  const started = (await searchParams).started;
  const byContact = new Map(contacts.map((c) => [c.id, c]));
  const rows = convs
    .map((c) => {
      const msgs = messages.filter((m) => m.conversationId === c.id && m.author !== "system").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      return { conv: c, contact: byContact.get(c.contactId), last: msgs.at(-1) };
    })
    .filter((r) => r.contact)
    .sort((a, b) => {
      const rank = (s: string) => (s === "handed_off" ? 0 : 1);
      return rank(a.conv.aiStatus) - rank(b.conv.aiStatus) || b.conv.updatedAt.localeCompare(a.conv.updatedAt);
    });
  const needYou = rows.filter((r) => r.conv.aiStatus === "handed_off").length;
  const hot = contacts.filter((c) => c.score === "hot").length;
  const live = process.env.LIVE_SENDING === "true";
  const ai = process.env.ANTHROPIC_API_KEY ? "Claude" : "demo mode";

  return (
    <Shell
      active="/inbox"
      title="Inbox"
      sub={`${settings.assistantName} is ${settings.assistantEnabled ? "on" : "off"} (${ai}) · ${live ? "messages send for real" : "test mode: nothing is sent to real people"}`}
    >
      {started !== undefined && (
        <p className="mb-4 rounded border border-gold bg-gold-soft px-4 py-3 text-sm">
          ✓ Started {started} conversation{started === "1" ? "" : "s"}{live ? "" : " (test mode: saved, not actually sent)"}. Replies will show up here.
        </p>
      )}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [needYou, "need you now", needYou ? "text-bad" : ""],
          [hot, "hot leads", ""],
          [rows.filter((r) => r.conv.aiStatus === "active").length, `${settings.assistantName} is handling`, ""],
          [contacts.length, "contacts", ""],
        ].map(([n, l, tone]) => (
          <div key={String(l)} className="rounded-md bg-soft p-4">
            <div className={`text-3xl font-semibold leading-none ${tone}`}>{n}</div>
            <div className="mt-1 text-sm text-mut">{l}</div>
          </div>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-md border border-dashed border-line p-8 text-center">
          <h2 className="text-lg">No conversations yet</h2>
          <p className="mt-2 text-mut">
            When a lead fills in a form or starts a chat on your websites, {settings.assistantName} replies within a minute and the conversation appears here.{" "}
            <Link href="/try" className="text-acc underline">Try it yourself</Link>.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {rows.map(({ conv, contact, last }) => (
            <li key={conv.id}>
              <Link href={`/inbox/${conv.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 py-4 hover:bg-soft sm:px-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <b className="truncate">{contact!.name || contact!.phone || contact!.email}</b>
                  <ScorePill score={contact!.score} />
                  <AiPill status={conv.aiStatus} />
                  <span className="text-sm text-mut">{channelName(conv.channel)}</span>
                </div>
                <span className="text-sm text-mut">{when(last?.createdAt ?? conv.updatedAt)}</span>
                <p className="col-span-2 truncate text-[15px] text-mut">
                  {conv.aiStatus === "handed_off" && conv.handoffReason ? <b className="text-bad">{conv.handoffReason}. </b> : null}
                  {last ? `${last.direction === "in" ? "" : last.author === "leo" ? "You: " : `${settings.assistantName}: `}${last.body}` : ""}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}
