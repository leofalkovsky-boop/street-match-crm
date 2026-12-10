import { connection } from "next/server";
import { getStore } from "@/lib/db";
import { todayToronto } from "@/lib/dates";
import { applyFilter, filterFromParams, taskCounts } from "@/lib/contact-filter";
import { PrintButton } from "./print-button";

/**
 * Mailing labels: 3 across × 10 down on letter paper (Avery 5160 / 8160 size).
 * Only contacts with a mailing address are printed.
 */
export default async function LabelsPage({ searchParams }: PageProps<"/contacts/labels">) {
  await connection();
  const sp = await searchParams;
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) for (const x of Array.isArray(v) ? v : v ? [v] : []) params.append(k, x);
  const store = getStore();
  const all = await store.list("contacts");
  const ids = params.getAll("ids");
  const picked = ids.length ? all.filter((c) => ids.includes(c.id)) : applyFilter(all, filterFromParams(params), taskCounts(await store.list("tasks"), todayToronto()));
  const withAddress = picked.filter((c) => c.address && c.addressType !== "work");

  return (
    <main className="labels-page">
      <style>{`
        @page { size: letter; margin: 0.5in 0.19in 0 0.19in; }
        .labels-page { font-family: Inter, system-ui, sans-serif; color: #000; background: #fff; }
        .sheet { display: grid; grid-template-columns: repeat(3, 2.625in); grid-auto-rows: 1in; column-gap: 0.125in; }
        .label { padding: 0.12in 0.18in; font-size: 11pt; line-height: 1.25; overflow: hidden; }
        @media print { .no-print { display: none !important; } }
      `}</style>
      <div className="no-print p-6">
        <h1 className="text-3xl">Mailing labels</h1>
        <p className="mt-1 text-mut">
          {withAddress.length} label{withAddress.length === 1 ? "" : "s"} for Avery 5160 / 8160 (30 per sheet).
          {picked.length > withAddress.length ? ` ${picked.length - withAddress.length} selected contacts have no home or mailing address and are left out.` : ""}
        </p>
        <PrintButton />
      </div>
      <div className="sheet">
        {withAddress.map((c) => {
          const parts = (c.address ?? "").split(",").map((x) => x.trim()).filter(Boolean);
          const street = parts.shift() ?? "";
          const rest = parts.join(", ");
          return (
            <div key={c.id} className="label">
              <div>{c.name}</div>
              <div>{street}</div>
              <div>{[rest, c.postal && !rest.includes(c.postal) ? c.postal : ""].filter(Boolean).join("  ")}</div>
            </div>
          );
        })}
      </div>
    </main>
  );
}
