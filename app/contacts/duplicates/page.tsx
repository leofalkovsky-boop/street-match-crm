import Link from "next/link";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { findDuplicates } from "@/lib/duplicates";
import { mergeAllSafe, mergeGroup } from "@/lib/duplicate-actions";
import { Shell } from "@/components/Shell";

export default async function DuplicatesPage() {
  await connection();
  const groups = findDuplicates(await getStore().list("contacts"));
  const safe = groups.filter((g) => g.safe);
  const review = groups.filter((g) => !g.safe);
  const shown = [...safe, ...review].slice(0, 100);

  return (
    <Shell active="/contacts" title="Possible duplicates" sub={`${groups.length} group${groups.length === 1 ? "" : "s"} found`}>
      <p className="mb-4 max-w-3xl text-[15px] text-mut">
        Merging keeps one contact with everything from both: every email and phone found, the address, all tags (so they still show under each platform), notes,
        tasks, deals, conversations and files. The record with the most contact details is kept.
      </p>
      {safe.length ? (
        <form action={mergeAllSafe} className="card mb-6 flex flex-wrap items-center gap-3 p-4">
          <p className="flex-1 text-[15px]">
            <b>{safe.length}</b> group{safe.length === 1 ? " is" : "s are"} safe to merge: the same email or phone, or the same name where only one record has an email or
            phone.
          </p>
          <button className="btn btn-pri">Merge all {safe.length}</button>
        </form>
      ) : null}
      {groups.length ? (
        <ul className="grid gap-3">
          {shown.map((g) => (
            <li key={g.key} className="card p-4">
              <form action={mergeGroup}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold">
                    {g.reason}
                    {g.safe ? <span className="pill ml-2">Safe</span> : <span className="pill ml-2 !bg-soft !text-bad">Check first: different details</span>}
                  </span>
                  <button className="btn">Merge</button>
                </div>
                <ul className="grid gap-1.5 text-[15px]">
                  {g.contacts.map((c, i) => (
                    <li key={c.id} className="flex flex-wrap items-baseline gap-x-3">
                      <input type="hidden" name="ids" value={c.id} />
                      <label className="flex items-center gap-1.5">
                        <input type="radio" name="keep" value={c.id} defaultChecked={i === 0} aria-label={`Keep ${c.name}`} /> Keep
                      </label>
                      <Link href={`/contacts/${c.id}`} className="font-semibold text-acc">{c.name}</Link>
                      <span className="text-sm text-mut">{[c.email, c.phone, c.address].filter(Boolean).join(" · ") || "no contact details"}</span>
                      <span className="text-sm text-gold-ink">{(c.tags ?? []).join(", ")}</span>
                    </li>
                  ))}
                </ul>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-mut">No duplicates found.</p>
      )}
      {groups.length > shown.length ? <p className="mt-3 text-sm text-mut">Showing the first {shown.length}. Merge these to see the rest.</p> : null}
    </Shell>
  );
}
