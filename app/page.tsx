import Link from "next/link";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { addDays, daysSince, fmtDay, money, todayToronto } from "@/lib/dates";
import { Shell, when } from "@/components/Shell";
import { NewTaskForm, TaskRow } from "@/components/Tasks";
import type { Task } from "@/lib/types";
import { findOpportunities } from "@/lib/opportunities";

export default async function TodayPage() {
  await connection();
  const store = getStore();
  const [tasks, contacts, convs, matches, listings, deals] = await Promise.all([
    store.list("tasks"),
    store.list("contacts"),
    store.list("conversations"),
    store.list("street_matches"),
    store.list("listings"),
    store.list("deals"),
  ]);
  const t = todayToronto();
  const byContact = new Map(contacts.map((c) => [c.id, c]));
  const order = (a: Task, b: Task) => (a.due ?? "9").localeCompare(b.due ?? "9") || (a.time ?? "").localeCompare(b.time ?? "");
  const open = tasks.filter((x) => !x.done);
  const overdue = open.filter((x) => x.due && x.due < t).sort(order);
  const today = open.filter((x) => x.due === t).sort(order);
  const week = open.filter((x) => x.due && x.due > t && x.due <= addDays(t, 7)).sort(order);
  const undated = open.filter((x) => !x.due);
  const weekAgo = addDays(t, -7);
  const activeLately = contacts
    .filter((c) => c.lastActiveAt && c.lastActiveAt.slice(0, 10) >= weekAgo && !c.unsubscribedAt)
    .sort((a, b) => (b.lastActiveAt ?? "").localeCompare(a.lastActiveAt ?? ""))
    .slice(0, 8);
  const later = open.filter((x) => x.due && x.due > addDays(t, 7)).sort(order);
  const settings = await store.getSettings();
  const opps = findOpportunities(contacts, settings, t);
  const hotOpps = opps.filter((o) => o.kind === "rate-drop" || o.kind === "renew-now");
  const doneToday = tasks.filter((x) => x.done && (x.doneAt ?? "").slice(0, 10) === t);

  const needYou = convs.filter((c) => c.aiStatus === "handed_off").map((c) => ({ conv: c, contact: byContact.get(c.contactId) })).filter((x) => x.contact);
  const freshMatches = matches
    .filter((m) => !m.contactedAt && !m.dismissedAt && daysSince(m.createdAt) <= 7)
    .map((m) => ({ m, contact: byContact.get(m.contactId), listing: listings.find((l) => l.id === m.listingId) }))
    .filter((x) => x.contact && x.listing)
    .sort((a, b) => a.m.distanceMi - b.m.distanceMi)
    .slice(0, 6);
  const stale = contacts
    .filter((c) => ["New lead", "Active buyer", "Active seller"].includes(c.stage) && daysSince(c.lastContactedAt ?? c.createdAt) > 14 && !c.unsubscribedAt)
    .slice(0, 6);
  const closingSoon = deals
    .filter((d) => d.closeDate && d.closeDate >= t && d.closeDate <= addDays(t, 14) && !["Closed", "Lost"].includes(d.stage))
    .map((d) => ({ d, contact: byContact.get(d.contactId) }));
  // Birthdays, wedding anniversaries and home-purchase anniversaries in the next 7 days.
  const next7 = Array.from({ length: 7 }, (_, i) => addDays(t, i).slice(5));
  const birthdays = contacts
    .flatMap((c) =>
      (
        [
          ["Birthday", c.birthday],
          ["Wedding anniversary", c.weddingAnniversary],
          ["Home anniversary", c.purchaseDate],
        ] as const
      )
        .filter(([what, d]) => d && next7.includes(d.slice(5)) && (what === "Birthday" || d < t))
        .map(([what, d]) => ({ c, what, day: next7.indexOf(d!.slice(5)), years: Number(t.slice(0, 4)) - Number(d!.slice(0, 4)) })),
    )
    .filter((x) => !x.c.unsubscribedAt)
    .sort((a, b) => a.day - b.day)
    .slice(0, 10);
  const newLeads = contacts.filter((c) => daysSince(c.createdAt) <= 7 && c.source !== "Sample").length;

  const section = (title: string, list: Task[]) =>
    list.length ? (
      <>
        <h3 className="mt-5 font-sans text-sm font-semibold text-mut">{title} ({list.length})</h3>
        <ul>{list.map((x) => <TaskRow key={x.id} task={x} contact={x.contactId ? byContact.get(x.contactId) : undefined} />)}</ul>
      </>
    ) : null;

  const dateLine = new Date().toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric", timeZone: "America/Toronto" });

  return (
    <Shell active="/" title="Today" sub={`${dateLine} · ${today.length + overdue.length} to do`}>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [needYou.length, "leads waiting for you", needYou.length ? "text-bad" : ""],
          [overdue.length, "overdue", overdue.length ? "text-bad" : ""],
          [today.length, "due today", ""],
          [newLeads, "new leads this week", ""],
        ].map(([n, l, tone]) => (
          <div key={String(l)} className="rounded-md bg-soft p-4">
            <div className={`text-3xl font-semibold leading-none ${tone}`}>{n}</div>
            <div className="mt-1 text-sm text-mut">{l}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <section>
          <h2 className="text-3xl">Your day</h2>
          {overdue.length + today.length + week.length + undated.length + later.length + doneToday.length ? (
            <>
              {section("Overdue", overdue)}
              {section("Today", today)}
              {section("Next 7 days", week)}
              {section("Later", later)}
              {section("No date", undated)}
              {section("Done today", doneToday)}
            </>
          ) : (
            <p className="my-4 rounded-md border border-dashed border-line p-6 text-center text-mut">Nothing scheduled. Add a task below, or from any contact.</p>
          )}
          <div className="mt-5">
            <NewTaskForm contacts={[...contacts].sort((a, b) => a.name.localeCompare(b.name))} />
          </div>
        </section>

        <aside className="grid content-start gap-8">
          {needYou.length ? (
            <section>
              <h2 className="text-lg">Waiting for you</h2>
              <ul className="mt-2 divide-y divide-line border-y border-line">
                {needYou.map(({ conv, contact }) => (
                  <li key={conv.id}>
                    <Link href={`/inbox/${conv.id}`} className="block py-3">
                      <b>{contact!.name || contact!.phone}</b>
                      <span className="block text-sm text-bad">{conv.handoffReason}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {freshMatches.length ? (
            <section>
              <h2 className="text-lg">Street Match</h2>
              <p className="text-sm text-mut">Neighbours of new listings: a great reason to call.</p>
              <ul className="mt-2 divide-y divide-line border-y border-line">
                {freshMatches.map(({ m, contact, listing }) => (
                  <li key={m.id} className="py-3">
                    <Link href={`/contacts/${contact!.id}`} className="font-semibold text-acc">{contact!.name}</Link>
                    <span className="block text-sm text-mut">
                      {m.distanceMi} mi from {listing!.address} · {money(listing!.price)}
                    </span>
                  </li>
                ))}
              </ul>
              <Link href="/street-match" className="mt-2 inline-block text-acc">Open Street Match</Link>
            </section>
          ) : null}

          {hotOpps.length ? (
            <section>
              <h2 className="text-lg">Mortgage opportunities</h2>
              <ul className="mt-2 divide-y divide-line">
                {hotOpps.slice(0, 5).map((o) => (
                  <li key={o.contactId + o.kind} className="py-2">
                    <Link href={`/contacts/${o.contactId}`} className="font-semibold text-acc">{o.name}</Link>
                    <span className="block text-sm text-mut">{o.kind === "renew-now" ? `Renews ${o.maturityDate}` : `Paying ${o.rate?.toFixed(2)}% vs ${o.bestRate?.toFixed(2)}% today`}{o.saving ? ` · ≈ $${Math.round(o.saving)}/mo savings` : ""}</span>
                  </li>
                ))}
              </ul>
              <Link href="/opportunities" className="mt-2 inline-block text-acc">See all {opps.length} opportunities</Link>
            </section>
          ) : null}

          {activeLately.length ? (
            <section>
              <h2 className="text-lg">Most active this week</h2>
              <ul className="mt-2 divide-y divide-line">
                {activeLately.map((c) => (
                  <li key={c.id} className="py-2">
                    <Link href={`/contacts/${c.id}`} className="font-semibold text-acc">{c.name}</Link>
                    <span className="block text-sm text-mut">
                      Active {when(c.lastActiveAt)}
                      {c.propertyViews?.length ? ` · ${c.propertyViews.length} homes viewed` : ""}
                      {c.propertyViews?.[0] ? ` · last: ${c.propertyViews[0].address}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
              <Link href="/contacts?sort=active" className="mt-2 inline-block text-acc">See all by activity</Link>
            </section>
          ) : null}

          {closingSoon.length ? (
            <section>
              <h2 className="text-lg">Closing in the next 2 weeks</h2>
              <ul className="mt-2 grid gap-2">
                {closingSoon.map(({ d, contact }) => (
                  <li key={d.id}>
                    <Link href={`/pipeline/${d.id}`} className="text-acc">{contact?.name}: {d.address || d.side}</Link>
                    <span className="block text-sm text-mut">Closes {fmtDay(d.closeDate)} · {d.stage}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {stale.length ? (
            <section>
              <h2 className="text-lg">Active, no contact in 2+ weeks</h2>
              <ul className="mt-2 grid gap-2">
                {stale.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3">
                    <Link href={`/contacts/${c.id}`} className="text-acc">{c.name}</Link>
                    {c.phone ? <a className="btn !min-h-9 text-sm" href={`tel:${c.phone}`}>Call</a> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {birthdays.length ? (
            <section>
              <h2 className="text-lg">Birthdays &amp; anniversaries</h2>
              <ul className="mt-2 grid gap-1.5">
                {birthdays.map(({ c, what, day, years }) => (
                  <li key={c.id + what}>
                    <Link href={`/contacts/${c.id}`} className="text-acc">{c.name}</Link>
                    <span className="text-sm text-mut">
                      {" "}· {what}
                      {what !== "Birthday" && years > 0 ? ` (${years} yr${years === 1 ? "" : "s"})` : ""} · {day === 0 ? "today" : day === 1 ? "tomorrow" : `in ${day} days`}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {!needYou.length && !freshMatches.length && !stale.length && !closingSoon.length && !birthdays.length ? (
            <p className="text-mut">No one needs extra attention right now.</p>
          ) : null}
        </aside>
      </div>
    </Shell>
  );
}
