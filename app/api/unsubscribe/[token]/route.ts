import { getStore } from "@/lib/db";
import { nowIso } from "@/lib/db/store";
import { contactFromToken } from "@/lib/email/unsubscribe";

/** RFC 8058 one-click unsubscribe from Gmail/Outlook's built-in "Unsubscribe" button. */
export async function POST(_req: Request, ctx: RouteContext<"/api/unsubscribe/[token]">) {
  const { token } = await ctx.params;
  const id = contactFromToken(token);
  if (!id) return new Response("Invalid", { status: 400 });
  const store = getStore();
  const c = await store.get("contacts", id);
  if (c && !c.unsubscribedAt) await store.update("contacts", id, { unsubscribedAt: nowIso(), consentEmail: "none", consentSms: "none" });
  return new Response("Unsubscribed");
}
