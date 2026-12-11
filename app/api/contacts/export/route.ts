import { getStore } from "@/lib/db";
import { todayToronto } from "@/lib/dates";
import { applyFilter, contactsCsv, filterFromParams, taskCounts } from "@/lib/contact-filter";

/** CSV of the ticked contacts (?ids=…) or of everyone matching a filter. Protected by proxy.ts. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const store = getStore();
  const all = await store.list("contacts", undefined, { full: true });
  const ids = url.searchParams.getAll("ids");
  const rows = ids.length
    ? all.filter((c) => ids.includes(c.id))
    : applyFilter(all, filterFromParams(url.searchParams), taskCounts(await store.list("tasks"), todayToronto()));
  return new Response(contactsCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="contacts-${todayToronto()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
