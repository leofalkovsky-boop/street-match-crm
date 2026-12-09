import { createLead, LeadInput } from "@/lib/leads";
import { allowedOrigins, clientIp, corsHeaders, rateLimited, safeEqual } from "@/lib/http";

/**
 * New leads from the websites.
 * - Server-to-server (the leofalkovsky.com site's form handler): send header X-CRM-Key = LEADS_API_KEY.
 * - Straight from a browser form (leofalkovsky.ca): allowed only from the listed site origins, rate-limited.
 */
export async function OPTIONS(req: Request) {
  return new Response(null, { status: 204, headers: corsHeaders(req) });
}

export async function POST(req: Request) {
  const headers = corsHeaders(req);
  const key = req.headers.get("x-crm-key") ?? "";
  const trusted = !!process.env.LEADS_API_KEY && safeEqual(key, process.env.LEADS_API_KEY);
  if (!trusted) {
    const origin = req.headers.get("origin") ?? "";
    const devOk = process.env.NODE_ENV !== "production" && /^http:\/\/localhost(:\d+)?$/.test(origin);
    if (!allowedOrigins().includes(origin) && !devOk) return Response.json({ error: "Not allowed" }, { status: 403, headers });
    if (rateLimited(`lead:${clientIp(req)}`, 5, 10 * 60_000)) return Response.json({ error: "Too many requests" }, { status: 429, headers });
  }

  let body: unknown;
  try {
    const type = req.headers.get("content-type") ?? "";
    body = type.includes("application/json")
      ? await req.json()
      : Object.fromEntries((await req.formData()).entries());
  } catch {
    return Response.json({ error: "Invalid body" }, { status: 400, headers });
  }
  if (body && typeof body === "object" && "consent" in body && typeof body.consent === "string") {
    (body as Record<string, unknown>).consent = ["on", "true", "yes", "1"].includes(body.consent);
  }

  const parsed = LeadInput.safeParse(body);
  if (!parsed.success) {
    // A filled honeypot looks like success to the bot but saves nothing.
    if (parsed.error.issues.some((i) => i.path[0] === "website")) return Response.json({ ok: true }, { headers });
    return Response.json({ error: parsed.error.issues.map((i) => i.message).join("; ") }, { status: 400, headers });
  }

  const { contact, conversationId } = await createLead(parsed.data);
  return Response.json({ ok: true, contactId: contact.id, conversationId }, { headers });
}
