import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { deleteContact, enrollContacts, logActivity, stopCampaign } from "@/lib/actions";
import { fmtDay, money, short, todayToronto } from "@/lib/dates";
import { AiPill, ScorePill, Shell, channelName, when } from "@/components/Shell";
import { NewTaskForm, TaskRow } from "@/components/Tasks";
import { ContactForm } from "../form";
import { ACTIVITY_KINDS } from "@/lib/types";

export default async function ContactPage({ params }: PageProps<"/contacts/[id]">) {
  await connection();
  const { id } = await params;
  const store = getStore();
  const contact = await store.get("contacts", id);
  if (!contact) notFound();
  const [tasks, deals, activities, convs, matches, listings, campaigns] = await Promise.all([
    store.list("tasks", { contactId: id }),
    store.list("deals", { contactId: id }),
    store.list("activities", { contactId: id }),
    store.list("conversations", { contactId: id }),
    store.list("street_matches", { contactId: id }),
    store.list("listings"),
    store.list("campaigns"),
  ]);
  const camp = contact.campaignId ? campaigns.find((k) => k.id === contact.campaignId) : undefined;
  const messages = (await Promise.all(convs.map((c) => store.list("messages", { conversationId: c.id })))).flat();
  const open = tasks.filter((t) => !t.done).sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9"));

  // One timeline: logged activity + messages with Ava/Leo (grouped per conversation day).
  type Item = { at: string; kind: string; text: string; href?: string };
  const items: Item[] = [
    ...activities.map((a) => ({ at: `${a.date}T12:00:00`, kind: a.kind, text: a.note })),
    ...messages
      .filter((m) => m.author !== "system" && m.status !== "blocked")
      .map((m) => {
        const conv = convs.find((c) => c.id === m.conversationId)!;
        const who = m.direction === "in" ? contact.name.split(" ")[0] || "Lead" : m.author === "leo" ? "You" : "Ava";
        return { at: m.createdAt, kind: `${channelName(conv.channel)} · ${who}`, text: m.body, href: `/inbox/${conv.id}` };
      }),
  ].sort((a, b) => b.at.localeCompare(a.at));

  const listingById = new Map(listings.map((l) => [l.id, l]));
  const q = Object.entries(contact.qualification ?? {}).filter(([, v]) => v);
  const tel = contact.phone?.replace(/[^\d+]/g, "");

  return (
    <Shell
      active="/contacts"
      title={contact.name || contact.phone || contact.email || "Contact"}
      sub={
        <span className="flex flex-wrap items-center gap-2">
          <ScorePill score={contact.score} />
          <span>{contact.stage}</span>
          <span>· {contact.source}</span>
          {contact.unsubscribedAt ? <span className="pill !bg-soft !text-bad">Opted out of messages</span> : null}
          {contact.sample ? <span className="pill">Sample</span> : null}
        </span>
      }
    >
      <div className="mb-6 flex flex-wrap gap-2">
        {tel ? <a className="btn btn-pri" href={`tel:${tel}`}>Call</a> : null}
        {tel && !contact.unsubscribedAt ? <a className="btn" href={`sms:${tel}`}>Text</a> : null}
        {contact.email && !contact.unsubscribedAt ? <a className="btn" href={`mailto:${contact.email}`}>Email</a> : null}
        <Link className="btn" href={`/pipeline/new?contact=${contact.id}`}>New deal</Link>
      </div>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-8">
          <section>
            <h2 className="text-2xl">Log a call, meeting or note</h2>
            <form action={logActivity} className="mt-3 grid gap-3">
              <input type="hidden" name="contactId" value={contact.id} />
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="grid gap-1 text-sm font-medium">
                  Type
                  <select name="kind" className="field" defaultValue="Call">
                    {ACTIVITY_KINDS.map((k) => <option key={k}>{k}</option>)}
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-medium">
                  Date
                  <input name="date" type="date" className="field" defaultValue={todayToronto()} />
                </label>
                <label className="grid gap-1 text-sm font-medium">
                  Follow up on (optional)
                  <input name="followUp" type="date" className="field" />
                </label>
              </div>
              <label className="grid gap-1 text-sm font-medium">
                What happened
                <textarea name="note" required className="field min-h-20" placeholder="e.g. Left voicemail. Thinking of selling in spring, wants a value first." />
              </label>
              <button className="btn btn-pri justify-self-start">Save</button>
            </form>
          </section>

          <section>
            <h2 className="text-2xl">Tasks</h2>
            <ul className="mt-2">
              {open.map((t) => <TaskRow key={t.id} task={t} contact={contact} showContact={false} />)}
            </ul>
            {!open.length ? <p className="mb-3 text-mut">Nothing scheduled.</p> : null}
            <NewTaskForm contactId={contact.id} />
          </section>

          <section>
            <h2 className="text-2xl">Timeline</h2>
            {items.length ? (
              <ol className="mt-3 grid gap-4 border-l-2 border-line pl-4">
                {items.slice(0, 80).map((it, i) => (
                  <li key={i}>
                    <div className="text-sm text-mut">
                      {it.at.length === 19 ? fmtDay(it.at.slice(0, 10)) : when(it.at)} · <b className="text-ink">{it.kind}</b>
                      {it.href ? <> · <Link href={it.href} className="text-acc">open conversation</Link></> : null}
                    </div>
                    <p className="mt-0.5 whitespace-pre-wrap">{it.text}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-mut">No activity yet.</p>
            )}
          </section>
        </div>

        <aside className="grid content-start gap-8">
          <section>
            <h2 className="text-2xl">Details</h2>
            <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[15px]">
              {[
                ["Phone", contact.phone],
                ["Email", contact.email],
                ["Address", [contact.address, contact.postal].filter(Boolean).join(" ")],
                ["Company", contact.company],
                ["Birthday", contact.birthday ? fmtDay(contact.birthday) : ""],
                ["Last contact", contact.lastContactedAt ? when(contact.lastContactedAt) : "Never"],
                ["Messages", `texts ${contact.consentSms ?? "none"}, email ${contact.consentEmail ?? "none"}`],
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-mut">{k}</dt>
                    <dd className="break-words">{v}</dd>
                  </div>
                ))}
            </dl>
            {contact.notes ? <p className="mt-3 whitespace-pre-wrap rounded-xl bg-soft p-3 text-[15px]">{contact.notes}</p> : null}
            <details className="mt-3">
              <summary className="cursor-pointer text-acc">Edit details</summary>
              <div className="mt-3">
                <ContactForm contact={contact} />
              </div>
            </details>
          </section>

          {q.length ? (
            <section>
              <h2 className="text-2xl">What Ava learned</h2>
              <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[15px]">
                {q.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-mut">{k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())}</dt>
                    <dd>{String(v)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          <section>
            <h2 className="text-2xl">Deals</h2>
            {deals.length ? (
              <ul className="mt-2 divide-y divide-line border-y border-line">
                {deals.map((d) => (
                  <li key={d.id}>
                    <Link href={`/pipeline/${d.id}`} className="flex justify-between gap-3 py-3">
                      <span>
                        <b>{d.side}: {d.address || "address TBD"}</b>
                        <span className="block text-sm text-mut">{d.stage} · {money(d.price)}</span>
                      </span>
                      <span className="tabular-nums">{short(((d.price ?? 0) * d.commissionPct) / 100)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-mut">No deals yet.</p>
            )}
          </section>

          <section>
            <h2 className="text-2xl">Campaign</h2>
            {camp ? (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span>In <Link href={`/campaigns/${camp.id}`} className="text-acc">{camp.name}</Link> since {fmtDay(contact.campaignStart)}</span>
                <form action={stopCampaign}>
                  <input type="hidden" name="contactId" value={contact.id} />
                  <button className="btn !min-h-9 text-sm">Stop</button>
                </form>
              </div>
            ) : campaigns.length && !contact.unsubscribedAt ? (
              <form action={enrollContacts} className="mt-2 flex flex-wrap gap-2">
                <input type="hidden" name="contactId" value={contact.id} />
                <input type="hidden" name="back" value={`/contacts/${contact.id}`} />
                <label htmlFor="campaignId" className="sr-only">Campaign</label>
                <select id="campaignId" name="campaignId" className="field !w-auto">
                  {campaigns.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                </select>
                <button className="btn">Start</button>
              </form>
            ) : (
              <p className="mt-2 text-mut">{contact.unsubscribedAt ? "Opted out of messages." : <>No campaigns yet. <Link href="/campaigns" className="text-acc">Set one up</Link>.</>}</p>
            )}
          </section>

          {convs.length ? (
            <section>
              <h2 className="text-2xl">Conversations</h2>
              <ul className="mt-2 grid gap-2">
                {convs.map((c) => (
                  <li key={c.id}>
                    <Link href={`/inbox/${c.id}`} className="flex items-center gap-2 text-acc">
                      {channelName(c.channel)} <AiPill status={c.aiStatus} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {matches.length ? (
            <section>
              <h2 className="text-2xl">Listed near them</h2>
              <ul className="mt-2 grid gap-1 text-[15px]">
                {matches.map((m) => {
                  const l = listingById.get(m.listingId);
                  return l ? (
                    <li key={m.id}>
                      <Link href={`/street-match?listing=${l.id}`} className="text-acc">{l.address}</Link> · {m.distanceMi} mi · {money(l.price)}
                    </li>
                  ) : null;
                })}
              </ul>
            </section>
          ) : null}

          <form action={deleteContact} className="border-t border-line pt-4">
            <input type="hidden" name="id" value={contact.id} />
            <details>
              <summary className="cursor-pointer text-sm text-mut">Delete this contact</summary>
              <p className="mt-2 text-sm text-mut">Removes the contact and all their tasks, deals, notes and conversations. This can&apos;t be undone.</p>
              <button className="btn mt-2 text-bad">Delete permanently</button>
            </details>
          </form>
        </aside>
      </div>
    </Shell>
  );
}
