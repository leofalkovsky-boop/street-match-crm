import Link from "next/link";
import type { ReactNode } from "react";
import { PropertyMap } from "@/components/PropertyMap";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { deleteContact, enrollContacts, stopCampaign } from "@/lib/actions";
import { daysSince, fmtDay, money, short, todayToronto } from "@/lib/dates";
import { AiPill, PriorityBadge, ScorePill, Shell, channelName, when } from "@/components/Shell";
import { addAdditionalContact, deleteContactFile, removeAdditionalContact, saveBuyerInfo, saveMortgage, savePrimeRate, saveSellerInfo, setCustomField, togglePin, uploadContactFile } from "@/lib/profile-actions";
import { RATE_TYPES, currentRate, estimateBalanceAtMaturity, monthsToMaturity, primeLabel } from "@/lib/mortgage";
import { priceRange } from "@/lib/contact-filter";
import { removeAlert, saveAlert, toggleAlert } from "@/lib/alert-actions";
import { canEmail } from "@/lib/email/send";
import { ALERT_EVENTS, ALERT_EVENT_LABELS, type Contact, type ContactFile, type HomeAlert } from "@/lib/types";
import { NewTaskForm, TaskRow } from "@/components/Tasks";
import { ContactForm } from "../form";
import { StageSelect } from "../stage-select";
import { Composer } from "./composer";

/** "an hour ago", "12 days ago", "3 months ago" */
function ago(iso?: string) {
  if (!iso) return "never";
  const d = daysSince(iso);
  if (d < 1 / 24) return "just now";
  if (d < 1) return `${Math.round(d * 24)} ${Math.round(d * 24) === 1 ? "hour" : "hours"} ago`;
  if (d < 45) return `${Math.round(d)} ${Math.round(d) === 1 ? "day" : "days"} ago`;
  const m = Math.round(d / 30);
  return m < 18 ? `${m} months ago` : `${Math.round(d / 365)} years ago`;
}

/** One AgentLocator-style card: grip, title, a short summary, an optional + action, collapsible body. */
function Panel({ title, sum, children, open = true, id }: { title: string; sum?: ReactNode; children?: ReactNode; open?: boolean; id?: string }) {
  if (!children) {
    return (
      <section id={id} className="panel">
        <h2 className="panel-h">{title} {sum ? <span className="sum">{sum}</span> : null}</h2>
      </section>
    );
  }
  return (
    <details id={id} open={open} className="panel group/p scroll-mt-20">
      <summary className="panel-h cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <span>{title}</span>
        {sum ? <span className="sum truncate">{sum}</span> : null}
        <span aria-hidden="true" className="ml-auto text-acc transition-transform group-open/p:rotate-180">⌄</span>
      </summary>
      <div className="mt-2 text-[14px]">{children}</div>
    </details>
  );
}

const TL_TABS = ["all", "pinned", "notes", "calls", "emails", "sms", "chat", "web"] as const;
type TlTab = (typeof TL_TABS)[number];

export default async function ContactPage({ params, searchParams }: PageProps<"/contacts/[id]">) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;
  const tl: TlTab = TL_TABS.includes(sp.tl as TlTab) ? (sp.tl as TlTab) : "all";
  const store = getStore();
  const contact = await store.get("contacts", id);
  if (!contact) notFound();
  const [settings, all, tasks, deals, activities, convs, matches, listings, campaigns, files] = await Promise.all([
    store.getSettings(),
    store.list("contacts", undefined, { columns: ["id", "name", "phone", "email", "stage", "createdAt", "sample"] }),
    store.list("tasks", { contactId: id }),
    store.list("deals", { contactId: id }),
    store.list("activities", { contactId: id }),
    store.list("conversations", { contactId: id }),
    store.list("street_matches", { contactId: id }),
    store.list("listings"),
    store.list("campaigns"),
    store.list("contact_files", { contactId: id }),
  ]);
  const camp = contact.campaignId ? campaigns.find((k) => k.id === contact.campaignId) : undefined;
  const messages = (await Promise.all(convs.map((c) => store.list("messages", { conversationId: c.id })))).flat();
  const open = tasks.filter((t) => !t.done).sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9"));

  // Previous / next lead, newest first (same order as the leads list).
  const order = all.filter((c) => !c.sample || contact.sample).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const idx = order.findIndex((c) => c.id === id);
  const prev = idx > 0 ? order[idx - 1] : undefined;
  const next = idx >= 0 && idx < order.length - 1 ? order[idx + 1] : undefined;

  // Timeline: logged activity + every message with Ava or Leo.
  type Item = { at: string; group: TlTab; icon: string; kind: string; text: string; href?: string; activityId?: string; pinned?: boolean; who?: string; failed?: boolean; plain?: boolean };
  const actGroup = (k: string): TlTab => (k === "Call" ? "calls" : k === "Email" ? "emails" : k === "Text" ? "sms" : /Property|Website/.test(k) ? "web" : k === "Note" ? "notes" : "all");
  const ICONS: Record<string, string> = { Call: "☎", Email: "✉", Text: "💬", "Property view": "⌂", "Property liked": "♥", "Website visit": "☆", "Stage change": "⇄", System: "ⓘ" };
  const first = contact.name.split(" ")[0] || "Lead";
  const items: Item[] = [
    ...activities.map((a) => {
      const dir = a.meta?.direction;
      const who = a.source && (a.kind === "Email" || a.kind === "Text" || a.kind === "Call") ? (dir === "in" ? `${first} › Leo Falkovsky` : `${a.meta?.bot ? "AI" : "Leo Falkovsky"} › ${first}`) : undefined;
      return {
        at: a.at ?? `${a.date}T${(a.createdAt ?? "").slice(11, 19) || "12:00:00"}`,
        group: actGroup(a.kind),
        icon: who && dir !== "in" ? "LF" : (ICONS[a.kind] ?? "✎"),
        kind: a.kind === "Call" && a.outcome ? `Call · ${a.outcome}` : a.kind,
        text: a.note,
        activityId: a.id,
        pinned: a.pinned,
        who: who ? `${who}${a.meta?.status ? ` · ${a.meta.status}` : ""}` : a.source ? `From ${a.source}` : undefined,
        failed: /fail|bounce/i.test(a.meta?.status ?? ""),
        plain: !!a.source && !["Note", "Call"].includes(a.kind),
      };
    }),
    ...messages
      .filter((m) => m.author !== "system" && m.status !== "blocked")
      .map((m) => {
        const conv = convs.find((c) => c.id === m.conversationId)!;
        const who = m.direction === "in" ? `${first} › You` : `${m.author === "leo" ? "Leo Falkovsky" : "Ava"} › ${first}`;
        const group: TlTab = conv.channel === "sms" ? "sms" : conv.channel === "email" ? "emails" : "chat";
        return { at: m.createdAt, group, icon: m.direction === "in" ? "↩" : m.author === "leo" ? "LF" : "AI", kind: channelName(conv.channel), text: m.body, href: `/inbox/${conv.id}`, who, failed: m.status === "failed" };
      }),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const count = (g: TlTab) => (g === "pinned" ? items.filter((i) => i.pinned).length : items.filter((i) => i.group === g).length);
  const shown = tl === "all" ? items : tl === "pinned" ? items.filter((i) => i.pinned) : items.filter((i) => i.group === tl);
  const ordered = tl === "all" ? [...shown.filter((i) => i.pinned), ...shown.filter((i) => !i.pinned)] : shown;

  const listingById = new Map(listings.map((l) => [l.id, l]));
  const q = Object.entries(contact.qualification ?? {}).filter(([, v]) => v);
  const tel = contact.phone?.replace(/[^\d+]/g, "");
  const smsConv = convs.find((c) => c.channel === "sms");
  const lastActive = [contact.lastActiveAt, ...messages.filter((m) => m.direction === "in").map((m) => m.createdAt)].filter(Boolean).sort().at(-1);
  const b = contact.buyerInfo ?? {};
  const se = contact.sellerInfo ?? {};
  const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const name = contact.name || contact.phone || contact.email || "Contact";

  const nav = (c: Contact | undefined, dir: "prev" | "next") => (
    <Link
      href={c ? `/contacts/${c.id}` : "#"}
      aria-label={dir === "prev" ? "Previous lead" : "Next lead"}
      aria-disabled={!c}
      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-lg ${c ? "bg-navy text-gold hover:bg-navy2" : "pointer-events-none bg-soft text-mut"}`}
    >
      {dir === "prev" ? "←" : "→"}
    </Link>
  );
  const card = (c: Contact | undefined, current = false) =>
    c ? (
      <Link
        href={`/contacts/${c.id}`}
        aria-current={current ? "page" : undefined}
        className={`min-w-0 flex-1 rounded-lg border bg-card px-3 py-1.5 text-center ${current ? "border-gold bg-gold-soft ring-1 ring-gold" : "border-line hover:border-gold"}`}
      >
        <span className="block truncate text-[14px] font-semibold text-navy dark:text-ink">{c.name || c.phone || c.email}</span>
        <span className="block text-[12px] italic text-mut">{c.stage}</span>
      </Link>
    ) : (
      <span className="block flex-1 max-sm:hidden" />
    );

  return (
    <Shell
      active="/contacts"
      wide
      actions={
        <>
          <Link href="/contacts" className="hover:underline">‹ All leads</Link>
          <Link href={`/pipeline/new?contact=${contact.id}`} className="hover:underline">New deal</Link>
          <Link href="/contacts/new" className="hover:underline">⊕ Add new lead</Link>
        </>
      }
    >
      {/* Lead switcher */}
      <div className="mb-3">
        <p className="mb-1.5 text-center text-[12px] text-mut">{idx >= 0 ? `${idx + 1} of ${order.length} leads` : ""}</p>
        <div className="flex items-center gap-2">
          {nav(prev, "prev")}
          <div className="flex min-w-0 flex-1 gap-2 max-sm:hidden">{card(prev)}{card(contact, true)}{card(next)}</div>
          <div className="flex min-w-0 flex-1 sm:hidden">{card(contact, true)}</div>
          {nav(next, "next")}
        </div>
      </div>

      <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1.05fr)]">
        {/* ---------- Left: who they are ---------- */}
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
          <section className="panel">
            <div className="flex items-start gap-3">
              <span aria-hidden="true" className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-navy font-serif text-[18px] font-semibold text-gold">
                {name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?"}
              </span>
              <div className="min-w-0 flex-1">
                <h1 className="break-words font-serif text-[23px] font-semibold leading-tight text-navy dark:text-ink">
                  {name}
                  <PriorityBadge p={contact.priority} />
                </h1>
                <div className="mt-1.5"><StageSelect id={contact.id} stage={contact.stage} name={name} /></div>
              </div>
            </div>
            <p className="mt-1 text-[13px] text-mut">
              Last contact {ago(contact.lastContactedAt)} · Last active {ago(lastActive)}
            </p>
            <div className="mt-2 grid gap-1 text-[14px]">
              {contact.phone ? <a href={`tel:${tel}`} className="text-acc">☎ {contact.phone}</a> : null}
              {contact.email ? <a href={`mailto:${contact.email}`} className="break-all text-acc">@ {contact.email}</a> : null}
              {contact.address ? <span>⌂ {[contact.address, contact.postal].filter(Boolean).join(" ")}</span> : null}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <ScorePill score={contact.score} />
              {contact.unsubscribedAt ? <span className="pill !bg-soft !text-bad">Opted out</span> : null}
              {contact.sample ? <span className="pill">Sample</span> : null}
            </div>
            <details className="mt-2">
              <summary className="cursor-pointer text-[13px] text-acc">{contact.address ? "Edit details" : "Add address and details"}</summary>
              <div className="mt-3"><ContactForm contact={contact} /></div>
            </details>
          </section>

          <Panel title="Additional Contacts" sum={contact.additionalContacts?.length ? `${contact.additionalContacts.length}` : "No additional contacts"} open={!!contact.additionalContacts?.length}>
            {contact.additionalContacts?.length ? (
              <ul className="grid gap-2">
                {contact.additionalContacts.map((a, i) => (
                  <li key={i} className="flex items-start justify-between gap-2">
                    <span>
                      <b>{a.name}</b>{a.relation ? ` · ${a.relation}` : ""}
                      <span className="block text-[13px] text-mut">{[a.phone, a.email].filter(Boolean).join(" · ")}</span>
                    </span>
                    <form action={removeAdditionalContact}>
                      <input type="hidden" name="contactId" value={contact.id} />
                      <input type="hidden" name="index" value={i} />
                      <button className="text-[13px] text-mut hover:text-bad" aria-label={`Remove ${a.name}`}>Remove</button>
                    </form>
                  </li>
                ))}
              </ul>
            ) : null}
            <form action={addAdditionalContact} className="mt-2 grid gap-2 sm:grid-cols-2">
              <input type="hidden" name="contactId" value={contact.id} />
              <Input name="name" label="Name" required />
              <Input name="relation" label="Relation" placeholder="Spouse" />
              <Input name="phone" label="Phone" type="tel" />
              <Input name="email" label="Email" type="email" />
              <button className="btn justify-self-start">Add person</button>
            </form>
          </Panel>

          <Panel title="Tags" sum={(contact.tags ?? []).length ? undefined : "No tags"}>
            <div className="flex flex-wrap gap-1.5">
              {(contact.tags ?? []).map((t) => (
                <Link key={t} href={`/contacts?tag=${encodeURIComponent(t)}`} className="rounded-full bg-navy px-2.5 py-0.5 text-[12px] font-medium text-[#f3e6c4] hover:bg-navy2">{t}</Link>
              ))}
            </div>
            <p className="mt-1 text-[12px] text-mut">Add or remove tags under Edit details.</p>
          </Panel>

          <Panel title="Lead Description" sum={contact.notes ? undefined : "No description added"} open={!!contact.notes}>
            {contact.notes ? <p className="max-h-64 overflow-auto whitespace-pre-wrap">{contact.notes}</p> : null}
          </Panel>

          <Panel title="Lead Data" sum={`Created on ${fmtDay(contact.createdAt.slice(0, 10))} · ${Math.floor(daysSince(contact.createdAt))} days ago`}>
            <Rows
              rows={[
                ["Lead Type", contact.leadType],
                ["Source", contact.source],
                ["Source page", contact.sourcePage],
                ["Ref. Source", contact.refSource],
                ["Price", priceRange(contact)],
                ["City", contact.city],
                ["Timeline", contact.timeline],
                ["Owns/Rents", contact.ownsOrRents === "owns" ? "Owns" : contact.ownsOrRents === "rents" ? "Rents" : undefined],
                ["House to Sell", contact.houseToSell === "yes" ? "Yes" : contact.houseToSell === "no" ? "No" : "Unknown"],
                ["Purchase Anniversary", contact.purchaseDate ? fmtDay(contact.purchaseDate) : undefined],
                ["Wedding Anniversary", contact.weddingAnniversary ? fmtDay(contact.weddingAnniversary) : undefined],
                ["DOB", contact.birthday ? fmtDay(contact.birthday) : undefined],
                ["Home phone", contact.homePhone],
                ["Work phone", contact.workPhone],
                ["Company", contact.company],
                ["Messages", `texts ${contact.consentSms ?? "none"}, email ${contact.consentEmail ?? "none"}`],
              ]}
            />
          </Panel>

          <MortgagePanel contact={contact} prime={settings.primeRate} />

          <Panel title="Custom Fields" sum={contact.customFields && Object.keys(contact.customFields).length ? undefined : "None"} open={!!(contact.customFields && Object.keys(contact.customFields).length)}>
            {contact.customFields && Object.keys(contact.customFields).length ? (
              <dl className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1">
                {Object.entries(contact.customFields).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-mut">{k}</dt>
                    <dd className="break-words">{/^https?:\/\//.test(v) ? <a href={v} target="_blank" rel="noopener noreferrer" className="text-acc">{v.replace(/^https?:\/\/(www\.)?/, "")}</a> : v}</dd>
                    <form action={setCustomField}>
                      <input type="hidden" name="contactId" value={contact.id} />
                      <input type="hidden" name="key" value={k} />
                      <button className="text-mut hover:text-bad" aria-label={`Remove ${k}`}>×</button>
                    </form>
                  </div>
                ))}
              </dl>
            ) : null}
            <form action={setCustomField} className="mt-2 flex flex-wrap gap-2">
              <input type="hidden" name="contactId" value={contact.id} />
              <input name="key" required maxLength={60} placeholder="Field" aria-label="Field name" className="field w-auto flex-1" />
              <input name="value" required maxLength={500} placeholder="Value" aria-label="Value" className="field w-auto flex-1" />
              <button className="btn">Add</button>
            </form>
          </Panel>

          <Panel title="Buyer Info" open={!!contact.buyerInfo}>
            <Rows rows={[["Areas", b.areas], ["Property", b.propertyType], ["Beds", b.beds], ["Baths", b.baths], ["Must-haves", b.mustHaves], ["Pre-approved", b.preApproved], ["Lender", b.lender]]} />
            <details className="mt-2">
              <summary className="cursor-pointer text-acc">{contact.buyerInfo ? "Edit" : "Add"} buyer info</summary>
              <form action={saveBuyerInfo} className="mt-3 grid gap-3">
                <input type="hidden" name="contactId" value={contact.id} />
                <Input name="areas" label="Areas" value={b.areas} placeholder="Barrie south end, Innisfil" />
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input name="propertyType" label="Property type" value={b.propertyType} placeholder="Detached" />
                  <Input name="beds" label="Beds" value={b.beds} placeholder="3+" />
                  <Input name="baths" label="Baths" value={b.baths} placeholder="2+" />
                </div>
                <Input name="mustHaves" label="Must-haves" value={b.mustHaves} placeholder="Garage, big yard" />
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-sm font-medium">
                    Pre-approved
                    <select name="preApproved" className="field" defaultValue={b.preApproved ?? ""}>
                      <option value="">Not asked</option>
                      <option value="yes">Yes</option>
                      <option value="in progress">In progress</option>
                      <option value="no">No</option>
                    </select>
                  </label>
                  <Input name="lender" label="Lender" value={b.lender} />
                </div>
                <button className="btn justify-self-start">Save buyer info</button>
              </form>
            </details>
          </Panel>

          <Panel title="Seller Info" open={!!contact.sellerInfo}>
            <Rows rows={[["Selling", se.address], ["Expects", se.expectedPrice ? `$${se.expectedPrice.toLocaleString()}` : undefined], ["Timeline", se.timeline], ["Why", se.reason], ["Mortgage with", se.mortgageWith]]} />
            <details className="mt-2">
              <summary className="cursor-pointer text-acc">{contact.sellerInfo ? "Edit" : "Add"} seller info</summary>
              <form action={saveSellerInfo} className="mt-3 grid gap-3">
                <input type="hidden" name="contactId" value={contact.id} />
                <Input name="address" label="Home they're selling" value={se.address ?? contact.address} />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input name="expectedPrice" label="Price they expect" value={se.expectedPrice} inputMode="numeric" />
                  <Input name="timeline" label="Timeline" value={se.timeline} />
                </div>
                <Input name="reason" label="Reason for selling" value={se.reason} />
                <Input name="mortgageWith" label="Current mortgage with" value={se.mortgageWith} />
                <button className="btn justify-self-start">Save seller info</button>
              </form>
            </details>
          </Panel>

          {contact.address ? (
            <Panel title="Map" open={false}>
              <PropertyMap place={{ address: contact.address, postal: contact.postal, lat: contact.lat, lng: contact.lng }} title="Their home" />
            </Panel>
          ) : null}

          <form action={deleteContact} className="panel">
            <input type="hidden" name="id" value={contact.id} />
            <details>
              <summary className="cursor-pointer text-[14px] text-bad">🗑 Delete Lead</summary>
              <p className="mt-2 text-[13px] text-mut">Removes the lead and all their tasks, deals, notes and conversations. This can&apos;t be undone.</p>
              <button className="btn mt-2 text-bad">Delete permanently</button>
            </details>
          </form>
        </div>

        {/* ---------- Middle: composer + timeline ---------- */}
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
          {!contact.unsubscribedAt && (
            <Link href={`/outreach?ids=${contact.id}&goal=${contact.mortgage ? "mortgage" : "pastClient"}`} className="btn btn-pri justify-self-start">
              💬 Start a conversation ({settings.assistantName} can take the replies)
            </Link>
          )}
          <Composer contactId={contact.id} email={contact.email} phone={contact.phone} smsConversation={smsConv?.id} optedOut={!!contact.unsubscribedAt} today={todayToronto()} />

          <section className="panel !p-0">
            <nav aria-label="Timeline filter" className="flex gap-1 overflow-x-auto border-b border-line px-3">
              {(
                [
                  ["all", "Timeline"],
                  ["pinned", `📌 Pinned ${count("pinned")}`],
                  ["notes", `Notes ${count("notes")}`],
                  ["calls", `Calls ${count("calls")}`],
                  ["emails", `Emails ${count("emails")}`],
                  ["sms", `SMS ${count("sms")}`],
                  ["chat", `Chat ${count("chat")}`],
                  ["web", `Website ${count("web")}`],
                ] as [TlTab, string][]
              ).map(([k, label]) => (
                <Link key={k} href={k === "all" ? `/contacts/${contact.id}` : `/contacts/${contact.id}?tl=${k}`} scroll={false} aria-current={tl === k ? "page" : undefined} className="ptab">
                  {label}
                </Link>
              ))}
            </nav>
            <ol className="grid gap-2 p-3">
              {ordered.slice(0, 120).map((it, i) => (
                <li key={i} className="flex gap-3 rounded-lg border border-line bg-card p-3 transition-colors hover:border-[#dccfae]">
                  <span aria-hidden="true" className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${it.icon === "LF" ? "bg-navy text-gold" : it.icon === "AI" ? "bg-[#5b4bb0] text-white" : "bg-gold-soft text-gold-ink"}`}>
                    {it.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="whitespace-pre-wrap break-words text-[14px]">
                      {it.activityId && !it.plain ? <b className="font-semibold">{it.kind}: </b> : null}
                      {it.text.length > 600 ? (
                        <details className="inline">
                          <summary className="inline cursor-pointer list-none">{it.text.slice(0, 280)}… <span className="text-acc">Show more</span></summary>
                          {it.text.slice(280)}
                        </details>
                      ) : (
                        it.text
                      )}
                    </p>
                    <p className="mt-1 text-[12px] text-mut">
                      {it.who ? <>{it.who} · </> : null}
                      {it.at.length === 19 && !it.who ? fmtDay(it.at.slice(0, 10)) : fullWhen(it.at)}
                      {it.who && !it.activityId ? <> · {it.kind}</> : null}
                      {it.failed ? <span className="text-bad"> · Failed to send</span> : null}
                      {it.href ? <> · <Link href={it.href} className="text-acc">open</Link></> : null}
                    </p>
                  </div>
                  {it.activityId ? (
                    <form action={togglePin}>
                      <input type="hidden" name="id" value={it.activityId} />
                      <button className={`text-[15px] ${it.pinned ? "" : "opacity-30 grayscale hover:opacity-80"}`} aria-label={it.pinned ? "Unpin" : "Pin"} title={it.pinned ? "Unpin" : "Pin"}>📌</button>
                    </form>
                  ) : null}
                </li>
              ))}
              {!ordered.length ? <li className="p-2 text-[14px] text-mut">Nothing here yet.</li> : null}
            </ol>
          </section>
        </div>

        {/* ---------- Right: tasks, activity, searches, campaigns ---------- */}
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 lg:col-span-2 lg:grid-cols-2 xl:col-span-1 xl:grid-cols-[minmax(0,1fr)]">
          <Panel title="Tasks" sum={open.length ? `${open.length} open` : "No open tasks"} open>
            {open.length ? (
              <ul>{open.map((t) => <TaskRow key={t.id} task={t} contact={contact} showContact={false} />)}</ul>
            ) : null}
            <NewTaskForm contactId={contact.id} />
          </Panel>

          <Panel title="Activity" sum={convs.length ? `Ava · ${convs.length} ${convs.length === 1 ? "conversation" : "conversations"}` : "No conversations yet"}>
            {convs.length ? (
              <ul className="grid gap-1.5">
                {convs.map((c) => (
                  <li key={c.id}>
                    <Link href={`/inbox/${c.id}`} className="flex items-center gap-2 text-acc">{channelName(c.channel)} <AiPill status={c.aiStatus} /></Link>
                  </li>
                ))}
              </ul>
            ) : null}
            {q.length ? (
              <>
                <p className="mt-3 text-[13px] font-semibold">What Ava learned</p>
                <Rows rows={q.map(([k, v]) => [k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()), String(v)])} />
              </>
            ) : null}
            {contact.sourcePage ? (
              <p className="mt-2 flex justify-between gap-2 text-[13px]">
                <a href={contact.sourcePage} target="_blank" rel="noopener noreferrer" className="truncate text-acc">{contact.sourcePage.replace(/^https?:\/\//, "")}</a>
                <span className="shrink-0 text-mut">{ago(contact.createdAt)}</span>
              </p>
            ) : null}
          </Panel>

          <ViewsPanel views={contact.propertyViews ?? []} />

          <AlertsSection contact={contact} />

          {matches.length ? (
            <Panel title="Listed near them" sum={`${matches.length}`}>
              <ul className="grid gap-1">
                {matches.map((m) => {
                  const l = listingById.get(m.listingId);
                  return l ? (
                    <li key={m.id}>
                      <Link href={`/street-match?listing=${l.id}`} className="text-acc">{l.address}</Link> · {m.distanceMi} mi · {money(l.price)}
                    </li>
                  ) : null;
                })}
              </ul>
            </Panel>
          ) : null}

          <Panel title="E-Campaigns" sum={camp ? camp.name : "No active campaigns"} open={!!camp}>
            {camp ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>In <Link href={`/campaigns/${camp.id}`} className="text-acc">{camp.name}</Link> since {fmtDay(contact.campaignStart)}</span>
                <form action={stopCampaign}>
                  <input type="hidden" name="contactId" value={contact.id} />
                  <button className="btn !min-h-9">Stop</button>
                </form>
              </div>
            ) : campaigns.length && !contact.unsubscribedAt ? (
              <form action={enrollContacts} className="flex flex-wrap gap-2">
                <input type="hidden" name="contactId" value={contact.id} />
                <input type="hidden" name="back" value={`/contacts/${contact.id}`} />
                <label htmlFor="campaignId" className="sr-only">Campaign</label>
                <select id="campaignId" name="campaignId" className="field !w-auto flex-1">
                  {campaigns.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                </select>
                <button className="btn">Start</button>
              </form>
            ) : (
              <p className="text-mut">{contact.unsubscribedAt ? "Opted out of messages." : <>No campaigns yet. <Link href="/campaigns" className="text-acc">Set one up</Link>.</>}</p>
            )}
          </Panel>

          <Panel title="Transactions" sum={deals.length ? `${deals.length}` : "No transactions"} open={!!deals.length}>
            {deals.length ? (
              <ul className="divide-y divide-line">
                {deals.map((d) => (
                  <li key={d.id}>
                    <Link href={`/pipeline/${d.id}`} className="flex justify-between gap-3 py-2">
                      <span>
                        <b>{d.side}: {d.address || "address TBD"}</b>
                        <span className="block text-[13px] text-mut">{d.stage} · {money(d.price)}</span>
                      </span>
                      <span className="tabular-nums">{short(((d.price ?? 0) * d.commissionPct) / 100)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
            <Link href={`/pipeline/new?contact=${contact.id}`} className="mt-1 inline-block text-acc">+ New deal</Link>
          </Panel>

          <FilesPanel contactId={contact.id} files={files} kb={kb} />
        </div>
      </div>
    </Shell>
  );
}

function MortgagePanel({ contact, prime }: { contact: Contact; prime?: number }) {
  const m = contact.mortgage ?? {};
  const has = Object.keys(m).some((k) => k !== "updatedAt");
  const today = todayToronto();
  const months = monthsToMaturity(m, today);
  const rate = currentRate(m, prime);
  const est = estimateBalanceAtMaturity(m, prime);
  const ltv = m.propertyValue && m.balance ? Math.round((m.balance / m.propertyValue) * 100) : undefined;
  const due =
    months === undefined ? "" : months < 0 ? "matured" : months === 0 ? "this month" : `in ${months} ${months === 1 ? "month" : "months"}`;
  const tone = months === undefined ? "" : months < 0 ? "bg-[#fbe4df] text-bad" : months <= 6 ? "bg-gold-soft text-gold-ink" : "bg-soft text-mut";
  const variable = m.rateType && m.rateType !== "fixed";
  const sel = (name: string, label: string, value: string | undefined, opts: [string, string][]) => (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      <select name={name} className="field" defaultValue={value ?? ""}>
        <option value="">—</option>
        {opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
  return (
    <Panel
      title="Mortgage"
      id="mortgage"
      sum={has ? [m.lender, rate !== undefined ? `${rate}%` : "", m.rateType ? RATE_TYPES[m.rateType].split(" ")[0].toLowerCase() : "", m.maturityDate ? `matures ${fmtDay(m.maturityDate)}` : ""].filter(Boolean).join(" · ") : "Not on file"}
      open={has}
    >
      {has ? (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            {m.rateType ? <span className="pill">{RATE_TYPES[m.rateType]}</span> : null}
            {m.maturityDate ? <span className={`rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${tone}`}>Matures {fmtDay(m.maturityDate)} · {due}</span> : null}
            {m.arrangedByLeo ? <span className="rounded-full bg-navy px-2.5 py-0.5 text-[12px] font-semibold text-gold">Arranged by Leo</span> : null}
          </div>
          <Rows
            rows={[
              ["Lender", m.lender],
              ["Product", m.product],
              ["Rate", variable ? [primeLabel(m.primeOffset), rate !== undefined ? `= ${rate}% today${prime !== undefined && m.primeOffset !== undefined ? ` (prime ${prime}%)` : ""}` : ""].filter(Boolean).join(" ") || undefined : m.rate !== undefined ? `${m.rate}%` : undefined],
              ["Term", m.termYears ? `${m.termYears} years${m.startDate ? ` from ${fmtDay(m.startDate)}` : ""}` : undefined],
              ["Balance", m.balance ? `${money(m.balance)}${m.balanceDate ? ` as of ${fmtDay(m.balanceDate)}` : ""}` : undefined],
              ["At maturity", m.balanceAtMaturity ? `${money(m.balanceAtMaturity)}${est !== undefined && m.balanceAtMaturity === est ? " (estimate)" : ""}` : undefined],
              ["Amortization", m.amortizationYears ? `${m.amortizationYears} years left` : undefined],
              ["Payment", m.payment ? `${money(m.payment)} ${m.paymentFrequency ?? ""}`.trim() : undefined],
              ["Insurance", m.insurance],
              ["Property", [m.occupancy, m.propertyValue ? `worth ${money(m.propertyValue)}` : "", ltv ? `${ltv}% loan-to-value` : ""].filter(Boolean).join(" · ") || undefined],
              ["Notes", m.notes],
            ]}
          />
        </>
      ) : (
        <p className="text-mut">Add their rate, type, maturity and balance to get renewal reminders and search by them.</p>
      )}
      <details className="mt-2">
        <summary className="cursor-pointer text-acc">{has ? "Edit mortgage" : "Add mortgage"}</summary>
        <form action={saveMortgage} className="mt-3 grid gap-3">
          <input type="hidden" name="contactId" value={contact.id} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input name="lender" label="Lender" value={m.lender} placeholder="e.g. TD, Manulife Bank, MCAP" />
            <Input name="product" label="Product" value={m.product} placeholder="e.g. Conventional, Manulife One" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {sel("rateType", "Rate type", m.rateType, Object.entries(RATE_TYPES))}
            <Input name="rate" label="Rate % (fixed)" value={m.rate} inputMode="decimal" placeholder="4.29" />
            <Input name="primeOffset" label="Prime ± % (variable)" value={m.primeOffset} inputMode="decimal" placeholder="-0.90" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input name="termYears" label="Term (years)" value={m.termYears} inputMode="decimal" placeholder="5" />
            <Input name="startDate" label="Start date" value={m.startDate} type="date" />
            <Input name="maturityDate" label="Maturity date" value={m.maturityDate} type="date" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input name="balance" label="Balance $" value={m.balance} inputMode="numeric" />
            <Input name="balanceDate" label="Balance as of" value={m.balanceDate} type="date" />
            <Input name="amortizationYears" label="Amortization left (yrs)" value={m.amortizationYears} inputMode="decimal" placeholder="22" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Input name="payment" label="Payment $" value={m.payment} inputMode="numeric" />
            {sel("paymentFrequency", "Frequency", m.paymentFrequency, ["monthly", "semi-monthly", "bi-weekly", "accelerated bi-weekly", "weekly", "accelerated weekly"].map((v) => [v, v[0].toUpperCase() + v.slice(1)]))}
            <Input
              name="balanceAtMaturity"
              label="Balance at maturity $"
              value={m.balanceAtMaturity !== undefined && m.balanceAtMaturity !== est ? m.balanceAtMaturity : undefined}
              inputMode="numeric"
              placeholder={est !== undefined ? `Estimate: ${money(est)}` : "Leave blank to estimate"}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {sel("insurance", "Insurance", m.insurance, [["insured", "Insured (CMHC etc.)"], ["insurable", "Insurable"], ["uninsured", "Uninsured"]])}
            {sel("occupancy", "Occupancy", m.occupancy, [["owner-occupied", "Owner-occupied"], ["rental", "Rental"], ["second home", "Second home"]])}
            <Input name="propertyValue" label="Property value $" value={m.propertyValue} inputMode="numeric" />
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="arrangedByLeo" defaultChecked={!!m.arrangedByLeo} /> I arranged this mortgage</label>
          <label className="grid gap-1 text-sm font-medium">
            Notes
            <textarea name="notes" defaultValue={m.notes ?? ""} className="field min-h-16" placeholder="Penalty type, prepayment privileges, portability…" />
          </label>
          <button className="btn btn-pri justify-self-start">Save mortgage</button>
        </form>
        <form action={savePrimeRate} className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-[13px]">
          <label htmlFor="primeRate" className="text-mut">Prime rate used for variable rates</label>
          <input id="primeRate" name="primeRate" defaultValue={prime ?? ""} placeholder="e.g. 4.95" inputMode="decimal" className="field !min-h-9 !w-24 text-[14px]" />
          <span className="text-mut">%</span>
          <button className="btn !min-h-9">Update</button>
        </form>
      </details>
    </Panel>
  );
}

/** "11/29/2026 12:18 PM" in Toronto time, like AgentLocator's timeline. */
function fullWhen(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", { timeZone: "America/Toronto", month: "2-digit", day: "2-digit", year: "numeric", hour: "numeric", minute: "2-digit" }).replace(",", "");
}

function ViewsPanel({ views }: { views: import("@/lib/types").ViewedProperty[] }) {
  if (!views.length) return null;
  const total = views.reduce((n, v) => n + (v.views ?? 1), 0);
  const cities = [...new Set(views.map((v) => v.city).filter(Boolean))].slice(0, 3).join(", ");
  const prices = views.map((v) => v.price).filter((p): p is number => !!p);
  const range = prices.length ? `${money(Math.min(...prices))} to ${money(Math.max(...prices))}` : "";
  const row = (v: import("@/lib/types").ViewedProperty, i: number) => (
    <li key={i} className="flex gap-2 border-t border-line py-2 first:border-t-0">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-acc">{v.address}</p>
        <p className="text-[12px] text-mut">
          {[v.type, v.beds ? `${v.beds} bd` : "", v.baths ? `${v.baths} ba` : "", v.price ? money(v.price) : "", v.mls ? `MLS ${v.mls}` : ""].filter(Boolean).join(" · ")}
        </p>
        <p className="text-[12px] text-mut">
          Viewed {v.views ?? 1}×{v.photosViewed ? ` · ${v.photosViewed} photos` : ""}{v.lastViewed ? ` · last ${fmtDay(v.lastViewed.slice(0, 10))}` : ""}
          {v.saved ? " · ♥ saved" : ""}
          {v.soldPrice ? ` · sold ${money(v.soldPrice)}` : ""}
        </p>
      </div>
    </li>
  );
  return (
    <Panel title="Properties viewed" sum={`⌂ ${views.length} · ${total} views`}>
      <p className="mb-1 text-[13px]">
        Looked at <b>{views.length}</b> {views.length === 1 ? "property" : "properties"}{range ? <>, <b>{range}</b></> : null}{cities ? <> in <b>{cities}</b></> : null}.
      </p>
      <ul>{views.slice(0, 6).map(row)}</ul>
      {views.length > 6 ? (
        <details>
          <summary className="cursor-pointer text-[13px] text-acc">See all {views.length}</summary>
          <ul>{views.slice(6).map((v, i) => row(v, i + 6))}</ul>
        </details>
      ) : null}
    </Panel>
  );
}

function FilesPanel({ contactId, files, kb }: { contactId: string; files: ContactFile[]; kb: (n: number) => string }) {
  return (
    <Panel title="Files" sum={files.length ? `${files.length}` : "No files"} open={!!files.length}>
      {files.length ? (
        <ul className="grid gap-1.5">
          {files.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-2">
              <a href={`/api/files/${f.id}`} className="truncate text-acc">{f.name}</a>
              <span className="flex shrink-0 items-center gap-2 text-[13px] text-mut">
                {kb(f.size)}
                <form action={deleteContactFile}>
                  <input type="hidden" name="id" value={f.id} />
                  <button className="hover:text-bad" aria-label={`Delete ${f.name}`}>Delete</button>
                </form>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <form action={uploadContactFile} className="mt-2 flex flex-wrap items-center gap-2">
        <input type="hidden" name="contactId" value={contactId} />
        <input type="file" name="file" required aria-label="Choose a file" className="max-w-full text-[13px]" />
        <button className="btn">Upload</button>
      </form>
    </Panel>
  );
}

function Rows({ rows }: { rows: [string, string | number | undefined][] }) {
  const shown = rows.filter(([, v]) => v !== undefined && v !== "");
  if (!shown.length) return null;
  return (
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
      {shown.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-ink">{k}:</dt>
          <dd className="break-words font-medium">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Input({ name, label, value, ...rest }: { name: string; label: string; value?: string | number } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="grid gap-1 text-sm font-medium">
      {label}
      <input name={name} defaultValue={value ?? ""} className="field" {...rest} />
    </label>
  );
}

function AlertForm({ contactId, alert, address }: { contactId: string; alert?: HomeAlert; address?: string }) {
  return (
    <form action={saveAlert} className="mt-3 grid gap-3">
      <input type="hidden" name="contactId" value={contactId} />
      {alert ? <input type="hidden" name="alertId" value={alert.id} /> : null}
      <Input name="address" label="Home to watch" value={alert?.address ?? address} required />
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-sm font-medium">
          Area
          <select name="area" className="field" defaultValue={alert?.area ?? "street"}>
            <option value="street">Same street</option>
            <option value="radius">Radius</option>
            <option value="building">Same building (condo)</option>
          </select>
        </label>
        <Input name="radiusKm" label="Radius in km (if radius)" value={alert?.radiusKm ?? 1} inputMode="decimal" />
        <label className="grid gap-1 text-sm font-medium">
          How often
          <select name="frequency" className="field" defaultValue={alert?.frequency ?? "daily"}>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
        </label>
      </div>
      <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-[15px]">
        <legend className="mb-1 text-sm font-medium">Tell them about</legend>
        {ALERT_EVENTS.map((e) => (
          <label key={e} className="flex items-center gap-1.5">
            <input type="checkbox" name="events" value={e} defaultChecked={alert ? alert.events.includes(e) : true} /> {ALERT_EVENT_LABELS[e]}
          </label>
        ))}
      </fieldset>
      <button className="btn justify-self-start">{alert ? "Save alert" : "Start alerts"}</button>
    </form>
  );
}

/** Same street address, ignoring case, commas and the city. */
const sameHome = (a?: string, b?: string) => {
  const k = (x?: string) => (x ?? "").toLowerCase().split(",")[0].replace(/[^a-z0-9]/g, "");
  return !!a && k(a) === k(b);
};

function AlertsSection({ contact }: { contact: Contact }) {
  const alerts = contact.homeAlerts ?? [];
  const consent = canEmail(contact);
  const areaText = (a: HomeAlert) => (a.area === "street" ? "same street" : a.area === "building" ? "same building" : `within ${a.radiusKm ?? 1} km`);
  return (
    <details id="alerts" open className="panel group/p scroll-mt-20">
      <summary className="panel-h cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <span>Street Match alerts ({alerts.length})</span>
        <span aria-hidden="true" className="ml-auto text-acc transition-transform group-open/p:rotate-180">⌄</span>
      </summary>
      <div className="text-[14px]">
      {alerts.length && !consent ? (
        <p className="mt-2 rounded bg-soft p-3 text-[15px]">
          <b>Waiting for consent.</b> Alerts are set up, but won&apos;t be sent until they&apos;ve agreed to emails from you (edit details → &ldquo;May I email them?&rdquo;).
        </p>
      ) : null}
      {alerts.length ? (
        <ul className="mt-2 grid gap-3">
          {alerts.map((a) => (
            <li key={a.id} className="rounded border border-line p-3 text-[15px]">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span>
                  <b>{a.address}</b>
                  <span className="block text-sm text-mut">
                    {areaText(a)} · {a.frequency} · {a.events.map((e) => ALERT_EVENT_LABELS[e].toLowerCase()).join(", ")}
                    {a.source ? ` · from ${a.source}` : ""}
                  </span>
                </span>
                <span className={`pill ${a.active ? "" : "!bg-soft !text-mut"}`}>{a.active ? "On" : "Paused"}</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-sm">
                <form action={toggleAlert}>
                  <input type="hidden" name="contactId" value={contact.id} />
                  <input type="hidden" name="alertId" value={a.id} />
                  <button className="text-acc underline underline-offset-2">{a.active ? "Pause" : "Turn on"}</button>
                </form>
                <details>
                  <summary className="cursor-pointer text-acc underline underline-offset-2">Edit</summary>
                  <AlertForm contactId={contact.id} alert={a} />
                </details>
                <form action={removeAlert}>
                  <input type="hidden" name="contactId" value={contact.id} />
                  <input type="hidden" name="alertId" value={a.id} />
                  <button className="text-mut hover:text-bad">Remove</button>
                </form>
              </div>
              {sameHome(a.address, contact.address) ? null : (
                <details className="mt-2">
                  <summary className="cursor-pointer text-sm text-acc underline underline-offset-2">Map of this home</summary>
                  <div className="mt-2"><PropertyMap place={{ address: a.address, postal: a.postal, lat: a.lat, lng: a.lng }} height={220} /></div>
                </details>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-mut">Not enrolled. Let them know when homes near theirs list, sell or change price.</p>
      )}
      <details className="mt-2">
        <summary className="cursor-pointer text-acc">{alerts.length ? "Watch another home" : "Enroll in Street Match"}</summary>
        <AlertForm contactId={contact.id} address={alerts.length ? "" : contact.address} />
      </details>
      </div>
    </details>
  );
}
