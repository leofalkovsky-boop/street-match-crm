import Link from "next/link";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { createEmailFromTemplate } from "@/lib/actions";
import { TEMPLATES } from "@/lib/email/templates";
import { Shell, when } from "@/components/Shell";

export default async function EmailsPage() {
  await connection();
  const store = getStore();
  const [designs, s] = await Promise.all([store.list("email_designs"), store.getSettings()]);
  return (
    <Shell active="/emails" title="Emails" sub="Designed emails for your clients: market updates, listings, renewals and more.">
      {!s.mailingAddress ? (
        <p className="mb-5 rounded-xl bg-[light-dark(#fde8dc,#3a1d0e)] p-4 text-bad">
          Add your mailing address in <Link href="/emails/settings" className="underline">email settings</Link>. Canada&apos;s anti-spam law (CASL) requires it in every email you send.
        </p>
      ) : null}
      <section>
        <h2 className="text-2xl">Start a new email</h2>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TEMPLATES.map((t) => (
            <form key={t.key} action={createEmailFromTemplate}>
              <input type="hidden" name="template" value={t.key} />
              <button className="btn h-full w-full !justify-start whitespace-normal py-3 text-left">{t.label}</button>
            </form>
          ))}
        </div>
      </section>
      <section className="mt-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl">Your emails</h2>
          <Link href="/emails/settings" className="btn">Brand and footer settings</Link>
        </div>
        {designs.length ? (
          <ul className="mt-3 divide-y divide-line border-y border-line">
            {designs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map((d) => (
              <li key={d.id}>
                <Link href={`/emails/${d.id}`} className="flex flex-wrap justify-between gap-2 py-3">
                  <span><b>{d.name}</b><span className="block text-sm text-mut">{d.subject || "No subject yet"}</span></span>
                  <span className="text-sm text-mut">Edited {when(d.updatedAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-mut">No emails yet. Pick a template above to start.</p>}
      </section>
    </Shell>
  );
}
