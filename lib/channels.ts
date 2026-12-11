import "server-only";
import type { Channel, Contact, Message, Settings } from "@/lib/types";

export type SendResult = { status: Message["status"]; note?: string };

const twilioReady = () =>
  !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER);
const emailReady = () => !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

/** Real sending only when LIVE_SENDING=true, so nothing reaches real people by accident while testing. */
const live = () => process.env.LIVE_SENDING === "true";

export function toE164(phone?: string) {
  const d = (phone ?? "").replace(/[^\d+]/g, "");
  if (d.startsWith("+")) return d;
  if (d.length === 10) return "+1" + d;
  if (d.length === 11 && d.startsWith("1")) return "+" + d;
  return null;
}

export async function sendSms(to: string, body: string): Promise<SendResult> {
  const num = toE164(to);
  if (!num) return { status: "failed", note: "No valid phone number" };
  if (!twilioReady() || !live()) return { status: "simulated", note: "Twilio not connected or LIVE_SENDING off" };
  const sid = process.env.TWILIO_ACCOUNT_SID!;
  const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64");
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: { Authorization: `Basic ${auth}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: num, From: process.env.TWILIO_FROM_NUMBER!, Body: body }),
  });
  if (!res.ok) return { status: "failed", note: `Twilio ${res.status}: ${(await res.text()).slice(0, 200)}` };
  return { status: "sent" };
}

export async function sendEmail(to: string, subject: string, body: string, s: Settings): Promise<SendResult> {
  if (!to) return { status: "failed", note: "No email address" };
  if (!emailReady() || !live()) return { status: "simulated", note: "Email not connected or LIVE_SENDING off" };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [to],
      reply_to: process.env.EMAIL_REPLY_TO || s.agentEmail,
      subject,
      text: body,
    }),
  });
  if (!res.ok) return { status: "failed", note: `Email ${res.status}: ${(await res.text()).slice(0, 200)}` };
  return { status: "sent" };
}

/** Deliver a message to a lead on its channel. Chat messages are picked up by the widget, so they're "sent" once stored. */
export async function deliver(channel: Channel, contact: Contact, body: string, s: Settings, subject?: string): Promise<SendResult> {
  if (channel === "chat") return { status: "sent" };
  if (channel === "sms") return sendSms(contact.phone ?? "", body);
  return sendEmail(contact.email ?? "", subject || `Your home plans, ${(contact.name || "").split(" ")[0] || "there"}`, body, s);
}

/** Alert Leo: by text if his mobile is set and Twilio is live, otherwise by email, otherwise logged only. */
export async function alertLeo(s: Settings, text: string): Promise<SendResult> {
  if (s.agentMobile && twilioReady() && live()) return sendSms(s.agentMobile, text);
  if (emailReady() && live()) return sendEmail(s.agentEmail, "CRM alert", text, s);
  console.log("[alert for Leo]", text);
  return { status: "simulated", note: "Alert logged; no live channel connected" };
}
