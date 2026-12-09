import Link from "next/link";
import { revalidatePath } from "next/cache";
import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { loadSampleData, removeSampleData } from "@/lib/seed";
import { ScorePill, Shell, when } from "@/components/Shell";

async function loadSamples() {
  "use server";
  await loadSampleData();
  revalidatePath("/", "layout");
}
async function removeSamples() {
  "use server";
  await removeSampleData();
  revalidatePath("/", "layout");
}

export default async function ContactsPage() {
  await connection();
  const store = getStore();
  const [contacts, convs] = await Promise.all([store.list("contacts"), store.list("conversations")]);
  const sorted = contacts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const hasSamples = contacts.some((c) => c.sample);

  return (
    <Shell active="/contacts" title="Contacts" sub={`${contacts.length} contacts`}>
      <form className="mb-4 flex flex-wrap gap-2">
        {hasSamples ? (
          <button formAction={removeSamples} className="btn">Remove sample data</button>
        ) : (
          <button formAction={loadSamples} className="btn">Load sample data</button>
        )}
      </form>
      {sorted.length ? (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[15px]">
            <thead>
              <tr className="text-left text-sm text-mut">
                {["Name", "Phone / email", "Stage", "Source", "Score", "Last contact"].map((h) => (
                  <th key={h} className="border-b border-line px-2 py-2 font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((c) => {
                const conv = convs.find((v) => v.contactId === c.id);
                return (
                  <tr key={c.id} className="align-top">
                    <td className="border-b border-line px-2 py-2.5">
                      {conv ? <Link className="font-semibold text-acc" href={`/inbox/${conv.id}`}>{c.name || "(no name)"}</Link> : <b>{c.name || "(no name)"}</b>}
                      {c.sample ? <span className="pill ml-2">Sample</span> : null}
                      <div className="text-sm text-mut">{c.address}</div>
                    </td>
                    <td className="border-b border-line px-2 py-2.5">{c.phone}<div className="text-sm text-mut break-all">{c.email}</div></td>
                    <td className="border-b border-line px-2 py-2.5">{c.stage}</td>
                    <td className="border-b border-line px-2 py-2.5">{c.source}</td>
                    <td className="border-b border-line px-2 py-2.5"><ScorePill score={c.score} /></td>
                    <td className="border-b border-line px-2 py-2.5 whitespace-nowrap">{c.lastContactedAt ? when(c.lastContactedAt) : <span className="text-mut">Never</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-line p-8 text-center">
          <h2 className="text-2xl">No contacts yet</h2>
          <p className="mt-2 text-mut">Load the sample data to try Street Match, or test the assistant on the next tab.</p>
        </div>
      )}
    </Shell>
  );
}
