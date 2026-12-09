import { z } from "zod";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { deliver } from "@/lib/channels";
import { receive } from "@/lib/assistant/engine";

/** Leo's actions on a conversation from the Inbox (protected by proxy.ts). */
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("takeover") }),
  z.object({ action: z.literal("handback") }),
  z.object({ action: z.literal("reply"), text: z.string().trim().min(1).max(2000) }),
  /** Testing only: pretend the lead sent this message. */
  z.object({ action: z.literal("simulate"), text: z.string().trim().min(1).max(1000) }),
]);

export async function POST(req: Request, ctx: RouteContext<"/api/conversations/[id]">) {
  const { id } = await ctx.params;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });

  const store = getStore();
  const conv = await store.get("conversations", id);
  if (!conv) return Response.json({ error: "Not found" }, { status: 404 });
  const contact = await store.get("contacts", conv.contactId);
  if (!contact) return Response.json({ error: "Contact not found" }, { status: 404 });

  const b = parsed.data;
  if (b.action === "takeover") await store.update("conversations", id, { aiStatus: "paused" });
  if (b.action === "handback") {
    if (contact.unsubscribedAt) return Response.json({ error: "This contact has opted out." }, { status: 409 });
    await store.update("conversations", id, { aiStatus: "active", handoffReason: undefined });
  }
  if (b.action === "simulate") {
    if (process.env.LIVE_SENDING === "true" && contact.source !== "Test form") {
      return Response.json({ error: "Simulated replies are only for test leads." }, { status: 403 });
    }
    await receive(id, b.text);
  }
  if (b.action === "reply") {
    if (contact.unsubscribedAt) return Response.json({ error: "This contact has opted out." }, { status: 409 });
    const s = await store.getSettings();
    // Leo replying himself pauses the assistant (and clears "needs you") so they don't talk over each other.
    if (conv.aiStatus === "active" || conv.aiStatus === "handed_off") await store.update("conversations", id, { aiStatus: "paused" });
    const r = await deliver(conv.channel, contact, b.text, s);
    await store.insert("messages", {
      id: newId(),
      conversationId: id,
      direction: "out",
      author: "leo",
      channel: conv.channel,
      body: b.text,
      status: r.status,
      statusNote: r.note,
      createdAt: nowIso(),
    });
    await store.update("contacts", contact.id, { lastContactedAt: nowIso() });
  }
  return Response.json({ ok: true, conversation: await store.get("conversations", id) });
}
