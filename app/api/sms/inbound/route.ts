import { createHmac } from "node:crypto";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { findContact } from "@/lib/leads";
import { receive } from "@/lib/assistant/engine";
import { safeEqual } from "@/lib/http";

/** Twilio signs every webhook; reject anything that isn't really from Twilio. */
function validTwilioSignature(req: Request, params: Record<string, string>) {
  const token = process.env.TWILIO_AUTH_TOKEN;
  const sig = req.headers.get("x-twilio-signature") ?? "";
  if (!token) return process.env.NODE_ENV !== "production";
  const url = process.env.APP_URL ? `${process.env.APP_URL}/api/sms/inbound` : req.url;
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const expected = createHmac("sha1", token).update(data).digest("base64");
  return safeEqual(sig, expected);
}

const twiml = () => new Response("<Response></Response>", { headers: { "Content-Type": "text/xml" } });

export async function POST(req: Request) {
  const params = Object.fromEntries((await req.formData()).entries()) as Record<string, string>;
  if (!validTwilioSignature(req, params)) return new Response("Forbidden", { status: 403 });

  const from = params.From ?? "";
  const text = (params.Body ?? "").trim();
  if (!from || !text) return twiml();

  const store = getStore();
  let contact = await findContact(undefined, from);
  if (!contact) {
    contact = await store.insert("contacts", {
      id: newId(),
      name: "",
      phone: from,
      stage: "New lead",
      source: "Text message",
      score: "unknown",
      qualification: {},
      // They texted first: implied consent to reply to their message.
      consentSms: "implied",
      consentSource: "Inbound text",
      consentDate: nowIso(),
      createdAt: nowIso(),
    });
  }

  // START re-subscribes someone who opted out.
  if (/^\s*(start|unstop|yes)\s*$/i.test(text) && contact.unsubscribedAt) {
    await store.update("contacts", contact.id, { unsubscribedAt: undefined, consentSms: "express", consentDate: nowIso() });
  }

  let conv = (await store.list("conversations", { contactId: contact.id, channel: "sms" }))[0];
  if (!conv) {
    const s = await store.getSettings();
    conv = await store.insert("conversations", {
      id: newId(),
      contactId: contact.id,
      channel: "sms",
      aiStatus: s.assistantEnabled ? "active" : "off",
      followUpsSent: 0,
      lastAsked: "intent",
      createdAt: nowIso(),
      updatedAt: nowIso(),
    });
  }
  await receive(conv.id, text);
  return twiml();
}
