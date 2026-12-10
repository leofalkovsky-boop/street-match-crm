import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { deleteCampaign, enrollContacts, stopCampaign } from "@/lib/actions";
import { fmtDay } from "@/lib/dates";
import { Shell } from "@/components/Shell";
import { CampaignForm } from "../form";

export default async function CampaignPage({ params, searchParams }: PageProps<"/campaigns/[id]">) {
  await connection();
  const { id } = await params;
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().toLowerCase();
  const store = getStore();
  const camp = await store.get("campaigns", id);
  if (!camp) notFound();
  const [contacts, campaigns, tasks] = await Promise.all([store.list("contacts"), store.list("campaigns"), store.list("tasks")]);
  const enrolled = contacts.filter((c) => c.campaignId === id);
  const nameOf = new Map(campaigns.map((c) => [c.id, c.name]));
  const pickable = contacts
    .filter((c) => c.campaignId !== id && !c.unsubscribedAt)
    .filter((c) => !q || [c.name, c.email, c.phone, c.stage, c.source].join(" ").toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 100);

  return (
    <Shell active="/campaigns" title={camp.name} sub={`${camp.steps.length} steps over ${camp.steps.at(-1)?.day ?? 0} days · ${enrolled.length} enrolled`}>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <section>
          <h2 className="mb-3 text-2xl">Steps</h2>
          <CampaignForm campaign={camp} />
          <form action={deleteCampaign} className="mt-8 border-t border-line pt-4">
            <input type="hidden" name="id" value={camp.id} />
            <details>
              <summary className="cursor-pointer text-sm text-mut">Delete this campaign</summary>
              <p className="mt-2 text-sm text-mut">Stops it for everyone enrolled and removes their remaining steps.</p>
              <button className="btn mt-2 text-bad">Delete campaign</button>
            </details>
          </form>
        </section>

        <aside className="grid content-start gap-8">
          <section>
            <h2 className="text-2xl">Enroll contacts</h2>
            <form action={`/campaigns/${id}`} className="mt-3 flex gap-2" role="search">
              <label htmlFor="q" className="sr-only">Find contacts</label>
              <input id="q" name="q" type="search" defaultValue={q} placeholder="Find contacts" className="field" />
              <button className="btn">Find</button>
            </form>
            <form action={enrollContacts} className="mt-3 grid gap-2">
              <input type="hidden" name="campaignId" value={id} />
              <input type="hidden" name="back" value={`/campaigns/${id}`} />
              <div className="grid max-h-80 gap-1 overflow-auto rounded-xl border border-line p-2">
                {pickable.map((c) => (
                  <label key={c.id} className="flex min-h-10 items-center gap-3 px-1 text-[15px]">
                    <input type="checkbox" name="contactId" value={c.id} className="size-5" />
                    <span>
                      {c.name} <span className="text-sm text-mut">{c.stage}{c.campaignId ? ` · in ${nameOf.get(c.campaignId) ?? "another campaign"}` : ""}</span>
                    </span>
                  </label>
                ))}
                {!pickable.length ? <p className="p-2 text-mut">No contacts to add.</p> : null}
              </div>
              <p className="text-sm text-mut">Someone already in another campaign is moved to this one. Opted-out contacts aren&apos;t listed.</p>
              <button className="btn btn-pri justify-self-start">Enroll selected</button>
            </form>
          </section>
          <section>
            <h2 className="text-2xl">Enrolled</h2>
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {enrolled.map((c) => {
                const left = tasks.filter((t) => t.contactId === c.id && t.campaignId === id && !t.done).length;
                return (
                  <li key={c.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span>
                      <Link href={`/contacts/${c.id}`} className="text-acc">{c.name}</Link>
                      <span className="block text-sm text-mut">Since {fmtDay(c.campaignStart)} · {left} step{left === 1 ? "" : "s"} left</span>
                    </span>
                    <form action={stopCampaign}>
                      <input type="hidden" name="contactId" value={c.id} />
                      <button className="btn !min-h-9 text-sm">Stop</button>
                    </form>
                  </li>
                );
              })}
            </ul>
            {!enrolled.length ? <p className="mt-2 text-mut">Nobody yet.</p> : null}
          </section>
        </aside>
      </div>
    </Shell>
  );
}
