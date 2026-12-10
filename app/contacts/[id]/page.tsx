import Link from "next/link";
import { PropertyMap } from "@/components/PropertyMap";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { deleteContact, enrollContacts, logActivity, stopCampaign } from "@/lib/actions";
import { fmtDay, money, short, todayToronto } from "@/lib/dates";
import { AiPill, PriorityBadge, ScorePill, Shell, channelName, when } from "@/components/Shell";
import { addAdditionalContact, deleteContactFile, removeAdditionalContact, saveBuyerInfo, saveSellerInfo, setCustomField, togglePin, uploadContactFile } from "@/lib/profile-actions";
import { priceRange } from "@/lib/contact-filter";
import { removeAlert, saveAlert, toggleAlert } from "@/lib/alert-actions";
import { canEmail } from "@/lib/email/send";
import { ALERT_EVENTS, ALERT_EVENT_LABELS, type HomeAlert } from "@/lib/types";
import { NewTaskForm, TaskRow } from "@/components/Tasks";
import { ContactForm } from "../form";
import { ACTIVITY_KINDS, CALL_OUTCOMES } from "@/lib/types";

export default async function ContactPage({ params }: PageProps<"/contacts/[id]">) {
  await connection();
  const { id } = await params;
  const store = getStore();
  const contact = await store.get("contacts", id);
  if (!contact) notFound();
  const [tasks, deals, activities, convs, matches, listings, campaigns, files] = await Promise.all([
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

  // One timeline: logged activity + messages with Ava/Leo (grouped per conversation day).
  type Item = { at: string; kind: string; text: string; href?: string; activityId?: string; pinned?: boolean };
  const pinned = activities.filter((a) => a.pinned).sort((a, b) => b.date.localeCompare(a.date));
  const items: Item[] = [
    ...activities
      .filter((a) => !a.pinned)
      .map((a) => ({ at: `${a.date}T12:00:00`, kind: a.kind === "Call" && a.outcome ? `Call · ${a.outcome}` : a.kind, text: a.note, activityId: a.id })),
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
          <PriorityBadge p={contact.priority} />
          <ScorePill score={contact.score} />
          <span>{contact.stage}</span>
          <span>· {contact.source}</span>
          {contact.unsubscribedAt ? <span className="pill !bg-soft !text-bad">Opted out of messages</span> : null}
          {contact.sample ? <span className="pill">Sample</span> : null}
          {(contact.tags ?? []).map((t) => (
            <Link key={t} href={`/contacts?tag=${encodeURIComponent(t)}`} className="rounded-full bg-acc2 px-2 py-0.5 text-[13px] text-acc">{t}</Link>
          ))}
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
            <h2 className="text-2xl">Log a call, note or meeting</h2>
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
              <fieldset className="flex flex-wrap gap-x-4 gap-y-1 text-[15px]">
                <legend className="mb-1 text-sm font-medium">Call outcome (for calls)</legend>
                {CALL_OUTCOMES.map((o) => (
                  <label key={o} className="flex items-center gap-1.5">
                    <input type="radio" name="outcome" value={o} /> {o}
                  </label>
                ))}
              </fieldset>
              <label className="grid gap-1 text-sm font-medium">
                What happened
                <textarea name="note" className="field min-h-20" placeholder="e.g. Left voicemail. Thinking of selling in spring, wants a value first." />
              </label>
              <div className="flex flex-wrap items-center gap-4">
                <button className="btn btn-pri">Save</button>
                <label className="flex items-center gap-1.5 text-[15px]"><input type="checkbox" name="pinned" /> Pin to the top</label>
              </div>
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

          {pinned.length ? (
            <section>
              <h2 className="text-2xl">Pinned</h2>
              <ul className="mt-3 grid gap-3">
                {pinned.map((a) => (
                  <li key={a.id} className="rounded-xl border border-line bg-soft p-3">
                    <div className="flex items-start justify-between gap-2 text-sm text-mut">
                      <span>{fmtDay(a.date)} · <b className="text-ink">{a.kind === "Call" && a.outcome ? `Call · ${a.outcome}` : a.kind}</b></span>
                      <form action={togglePin}><input type="hidden" name="id" value={a.id} /><button className="text-acc">Unpin</button></form>
                    </div>
                    <p className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap">{a.note}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section>
            <h2 className="text-2xl">Timeline</h2>
            {items.length ? (
              <ol className="mt-3 grid gap-4 border-l-2 border-line pl-4">
                {items.slice(0, 80).map((it, i) => (
                  <li key={i}>
                    <div className="text-sm text-mut">
                      {it.at.length === 19 ? fmtDay(it.at.slice(0, 10)) : when(it.at)} · <b className="text-ink">{it.kind}</b>
                      {it.href ? <> · <Link href={it.href} className="text-acc">open conversation</Link></> : null}
                      {it.activityId ? (
                        <form action={togglePin} className="inline">
                          <input type="hidden" name="id" value={it.activityId} /> · <button className="text-acc">Pin</button>
                        </form>
                      ) : null}
                    </div>
                    <p className="mt-0.5 whitespace-pre-wrap">{it.text}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-mut">{pinned.length ? "Nothing else yet." : "No activity yet."}</p>
            )}
          </section>
        </div>

        <aside className="grid content-start gap-8">
          <section>
            <h2 className="text-2xl">Details</h2>
            <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[15px]">
              {[
                ["Mobile", contact.phone],
                ["Home phone", contact.homePhone],
                ["Work phone", contact.workPhone],
                ["Email", contact.email],
                ["Address", [contact.address, contact.postal].filter(Boolean).join(" ")],
                ["Lead type", contact.leadType],
                ["Price", priceRange(contact)],
                ["Area", contact.city],
                ["Timeline", contact.timeline],
                ["Owns / rents", contact.ownsOrRents === "owns" ? "Owns" : contact.ownsOrRents === "rents" ? "Rents" : ""],
                ["House to sell", contact.houseToSell === "yes" ? "Yes" : contact.houseToSell === "no" ? "No" : ""],
                ["Referred by", contact.refSource],
                ["Source", contact.source],
                ["Company", contact.company],
                ["Birthday", contact.birthday ? fmtDay(contact.birthday) : ""],
                ["Anniversary", contact.weddingAnniversary ? fmtDay(contact.weddingAnniversary) : ""],
                ["Bought home", contact.purchaseDate ? fmtDay(contact.purchaseDate) : ""],
                ["Added", fmtDay(contact.createdAt.slice(0, 10))],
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
            {contact.address ? (
              <div className="mt-4">
                <PropertyMap place={{ address: contact.address, postal: contact.postal, lat: contact.lat, lng: contact.lng }} title="Their home" />
              </div>
            ) : null}
            {contact.notes ? <p className="mt-3 whitespace-pre-wrap rounded-xl bg-soft p-3 text-[15px]">{contact.notes}</p> : null}
            <details className="mt-3">
              <summary className="cursor-pointer text-acc">Edit details</summary>
              <div className="mt-3">
                <ContactForm contact={contact} />
              </div>
            </details>
          </section>

          <AlertsSection contact={contact} />

          <Extras contact={contact} files={files} />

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

function Rows({ rows }: { rows: [string, string | number | undefined][] }) {
  const shown = rows.filter(([, v]) => v !== undefined && v !== "");
  if (!shown.length) return null;
  return (
    <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[15px]">
      {shown.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-mut">{k}</dt>
          <dd className="break-words">{v}</dd>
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

function Extras({ contact, files }: { contact: import("@/lib/types").Contact; files: import("@/lib/types").ContactFile[] }) {
  const b = contact.buyerInfo ?? {};
  const se = contact.sellerInfo ?? {};
  const kb = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  return (
    <>
      <section>
        <h2 className="text-2xl">Buyer info</h2>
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
      </section>

      <section>
        <h2 className="text-2xl">Seller info</h2>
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
      </section>

      <section>
        <h2 className="text-2xl">Additional contacts</h2>
        {contact.additionalContacts?.length ? (
          <ul className="mt-2 grid gap-2 text-[15px]">
            {contact.additionalContacts.map((a, i) => (
              <li key={i} className="flex items-start justify-between gap-2">
                <span>
                  <b>{a.name}</b>{a.relation ? ` · ${a.relation}` : ""}
                  <span className="block text-sm text-mut">{[a.phone, a.email].filter(Boolean).join(" · ")}</span>
                </span>
                <form action={removeAdditionalContact}>
                  <input type="hidden" name="contactId" value={contact.id} />
                  <input type="hidden" name="index" value={i} />
                  <button className="text-sm text-mut hover:text-bad" aria-label={`Remove ${a.name}`}>Remove</button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-mut">Spouse, partner, co-buyer, lawyer…</p>
        )}
        <details className="mt-2">
          <summary className="cursor-pointer text-acc">Add a person</summary>
          <form action={addAdditionalContact} className="mt-3 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="contactId" value={contact.id} />
            <Input name="name" label="Name" required />
            <Input name="relation" label="Relation" placeholder="Spouse" />
            <Input name="phone" label="Phone" type="tel" />
            <Input name="email" label="Email" type="email" />
            <button className="btn justify-self-start">Add</button>
          </form>
        </details>
      </section>

      <section>
        <h2 className="text-2xl">Custom fields</h2>
        {contact.customFields && Object.keys(contact.customFields).length ? (
          <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 text-[15px]">
            {Object.entries(contact.customFields).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-mut">{k}</dt>
                <dd className="break-words">{/^https?:\/\//.test(v) ? <a href={v} target="_blank" rel="noopener noreferrer" className="text-acc">{v.replace(/^https?:\/\/(www\.)?/, "")}</a> : v}</dd>
                <form action={setCustomField}>
                  <input type="hidden" name="contactId" value={contact.id} />
                  <input type="hidden" name="key" value={k} />
                  <button className="text-sm text-mut hover:text-bad" aria-label={`Remove ${k}`}>×</button>
                </form>
              </div>
            ))}
          </dl>
        ) : null}
        <form action={setCustomField} className="mt-2 flex flex-wrap gap-2">
          <input type="hidden" name="contactId" value={contact.id} />
          <input name="key" required maxLength={60} placeholder="Field, e.g. Kids' school" aria-label="Field name" className="field w-auto flex-1" />
          <input name="value" required maxLength={500} placeholder="Value" aria-label="Value" className="field w-auto flex-1" />
          <button className="btn">Add</button>
        </form>
      </section>

      <section>
        <h2 className="text-2xl">Files</h2>
        {files.length ? (
          <ul className="mt-2 grid gap-1.5 text-[15px]">
            {files.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-2">
                <a href={`/api/files/${f.id}`} className="truncate text-acc">{f.name}</a>
                <span className="flex shrink-0 items-center gap-2 text-sm text-mut">
                  {kb(f.size)}
                  <form action={deleteContactFile}>
                    <input type="hidden" name="id" value={f.id} />
                    <button className="hover:text-bad" aria-label={`Delete ${f.name}`}>Delete</button>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-mut">Offers, IDs, pre-approval letters… (up to 4 MB each)</p>
        )}
        <form action={uploadContactFile} className="mt-2 flex flex-wrap items-center gap-2">
          <input type="hidden" name="contactId" value={contact.id} />
          <input type="file" name="file" required aria-label="Choose a file" className="max-w-full text-[15px]" />
          <button className="btn">Upload</button>
        </form>
      </section>
    </>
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

function AlertsSection({ contact }: { contact: import("@/lib/types").Contact }) {
  const alerts = contact.homeAlerts ?? [];
  const consent = canEmail(contact);
  const areaText = (a: HomeAlert) => (a.area === "street" ? "same street" : a.area === "building" ? "same building" : `within ${a.radiusKm ?? 1} km`);
  return (
    <section id="alerts" className="scroll-mt-6">
      <h2 className="text-2xl">Street Match alerts</h2>
      {alerts.length && !consent ? (
        <p className="mt-2 rounded-xl bg-soft p-3 text-[15px]">
          <b>Waiting for consent.</b> Alerts are set up, but won&apos;t be sent until they&apos;ve agreed to emails from you (edit details → &ldquo;May I email them?&rdquo;).
        </p>
      ) : null}
      {alerts.length ? (
        <ul className="mt-2 grid gap-3">
          {alerts.map((a) => (
            <li key={a.id} className="rounded-xl border border-line p-3 text-[15px]">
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
    </section>
  );
}
