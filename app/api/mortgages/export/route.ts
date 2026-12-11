import { getStore } from "@/lib/db";
import { todayToronto } from "@/lib/dates";
import { bookCsv, buildBook } from "@/lib/mortgage-book";

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const store = getStore();
  const [settings, contacts] = await Promise.all([store.getSettings(), store.list("contacts")]);
  const today = todayToronto();
  const { rows } = buildBook(contacts, { filter: p.get("filter") ?? undefined, q: p.get("q") ?? undefined, sort: p.get("sort") ?? undefined, dir: p.get("dir") ?? undefined }, today, settings.primeRate);
  return new Response(bookCsv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="Mortgage book ${today}.csv"`,
      "cache-control": "no-store",
    },
  });
}
