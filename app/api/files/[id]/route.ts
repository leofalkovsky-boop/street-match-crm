import { getStore } from "@/lib/db";

/** Downloads a contact's file (protected by proxy.ts). Cloud files go through a 60-second private link. */
export async function GET(_req: Request, ctx: RouteContext<"/api/files/[id]">) {
  const { id } = await ctx.params;
  const store = getStore();
  const f = await store.get("contact_files", id);
  if (!f) return new Response("Not found", { status: 404 });
  const got = await store.getFile(f.path, f.name);
  if ("redirect" in got) return Response.redirect(got.redirect, 302);
  return new Response(got.bytes as BodyInit, {
    headers: { "Content-Type": f.mime, "Content-Disposition": `attachment; filename="${f.name.replace(/"/g, "")}"`, "Cache-Control": "private, no-store" },
  });
}
