import { z } from "zod";
import { getStore } from "@/lib/db";
import { createLead } from "@/lib/leads";
import { receive } from "@/lib/assistant/engine";
import { clientIp, corsHeaders, rateLimited } from "@/lib/http";

/**
 * Website chat widget (public/widget.js).
 * POST { sessionId, name?, email?, phone?, consent?, text? }: first call with contact details starts the chat;
 * later calls send the visitor's message. GET ?sessionId=…&after=ISO returns new messages for the visitor.
 */
const Body = z.object({
  sessionId: z.string().min(16).max(64).regex(/^[A-Za-z0-9_-]+$/),
  name: z.string().trim().max(120).optional(),
  email: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(40).optional(),
  consent: z.boolean().optional(),
  page: z.string().max(300).optional(),
  text: z.string().trim().max(1000).optional(),
});

export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

async function conversationFor(sessionId: string) {
  return (await getStore().list("conversations", { chatSessionId: sessionId }))[0] ?? null;
}

async function visibleMessages(conversationId: string, after?: string) {
  return (await getStore().list("messages", { conversationId }))
    .filter((m) => m.author !== "system" || m.body.startsWith("You're unsubscribed"))
    .filter((m) => m.status !== "blocked" && (!after || m.createdAt > after))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((m) => ({ id: m.id, from: m.direction === "in" ? "you" : m.author === "leo" ? "leo" : "assistant", text: m.body, at: m.createdAt }));
}

export async function GET(req: Request) {
  const headers = corsHeaders(req);
  const url = new URL(req.url);
  const sessionId = url.searchParams.get("sessionId") ?? "";
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(sessionId)) return Response.json({ messages: [] }, { headers });
  const conv = await conversationFor(sessionId);
  if (!conv) return Response.json({ messages: [] }, { headers });
  return Response.json({ messages: await visibleMessages(conv.id, url.searchParams.get("after") ?? undefined) }, { headers });
}

export async function POST(req: Request) {
  const headers = corsHeaders(req);
  try {
    return await handlePost(req, headers);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error("[chat] POST failed:", err);
    return Response.json({ error: "Sorry, the chat hit a problem. Please try again in a minute.", detail }, { status: 500, headers });
  }
}

async function handlePost(req: Request, headers: Record<string, string>) {
  const origin = req.headers.get("origin");
  if (!headers["Access-Control-Allow-Origin"] && origin && origin !== new URL(req.url).origin) {
    return Response.json({ error: "Not allowed" }, { status: 403, headers });
  }
  if (rateLimited(`chat:${clientIp(req)}`, 30, 60_000)) return Response.json({ error: "Too many messages" }, { status: 429, headers });

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid message" }, { status: 400, headers });
  const b = parsed.data;

  let conv = await conversationFor(b.sessionId);
  if (!conv) {
    if (!b.name || !(b.email || b.phone)) {
      return Response.json({ error: "Please share your name and an email or phone number to start." }, { status: 400, headers });
    }
    const { conversationId } = await createLead(
      { name: b.name, email: b.email, phone: b.phone, consent: !!b.consent, source: "Website chat", sourcePage: b.page, message: b.text },
      "chat",
      b.sessionId,
    );
    const created = conversationId ? await getStore().get("conversations", conversationId) : null;
    if (!created) return Response.json({ error: "Chat is unavailable right now." }, { status: 503, headers });
    conv = created;
    if (b.text) await receive(conv.id, b.text);
  } else if (b.text) {
    await receive(conv.id, b.text);
  }
  return Response.json({ messages: await visibleMessages(conv.id) }, { headers });
}
