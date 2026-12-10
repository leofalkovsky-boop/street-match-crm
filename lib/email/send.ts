import "server-only";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { todayToronto } from "@/lib/dates";
import { renderEmail, personalize, type RenderContext } from "./render";
import { unsubscribeToken, unsubscribeUrl } from "./unsubscribe";
import type { Contact, EmailDesign } from "@/lib/types";

/** Who may receive a designed (commercial) email under CASL. */
export function canEmail(c: Contact) {
  return !!c.email && !c.unsubscribedAt && (c.consentEmail === "express" || c.consentEmail === "implied");
}

export async function listingMap() {
  const all = await getStore().list("listings");
  return Object.fromEntries(all.map((l) => [l.id, { address: l.address, city: l.city, price: l.price, beds: l.beds, baths: l.baths, url: l.url }]));
}

async function deliver(to: string, subject: string, html: string, text: string, unsubscribe?: string) {
  const live = process.env.LIVE_SENDING === "true" && process.env.RESEND_API_KEY && process.env.EMAIL_FROM;
  if (!live) return { status: "simulated" as const };
  const headers: Record<string, string> = {};
  if (unsubscribe) {
    headers["List-Unsubscribe"] = `<${unsubscribe}>`;
    headers["List-Unsubscribe-Post"] = "List-Unsubscribe=One-Click";
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], reply_to: process.env.EMAIL_REPLY_TO, subject, html, text, headers }),
  });
  return res.ok ? { status: "sent" as const } : { status: "failed" as const, note: `${res.status}` };
}

export async function sendTest(design: EmailDesign) {
  const s = await getStore().getSettings();
  const ctx: RenderContext = { settings: s, listings: await listingMap(), recipient: { name: s.agentName, address: "12 Sample Cres" }, unsubscribeUrl: "#" };
  const { html, text } = renderEmail(design, ctx);
  return deliver(s.agentEmail, `[Test] ${personalize(design.subject, ctx)}`, html, text);
}

export async function sendToContacts(design: EmailDesign, contactIds: string[]) {
  const store = getStore();
  const s = await store.getSettings();
  const listings = await listingMap();
  const result = { sent: 0, simulated: 0, skipped: 0, failed: 0 };
  for (const id of contactIds) {
    const c = await store.get("contacts", id);
    if (!c || !canEmail(c)) {
      result.skipped++;
      continue;
    }
    const unsub = unsubscribeUrl(c.id);
    const ctx: RenderContext = { settings: s, listings, recipient: { name: c.name, address: c.address }, unsubscribeUrl: unsub };
    const { html, text } = renderEmail(design, ctx);
    const oneClick = `${process.env.APP_URL ?? ""}/api/unsubscribe/${unsubscribeToken(c.id)}`;
    const r = await deliver(c.email!, personalize(design.subject, ctx), html, text, oneClick);
    result[r.status]++;
    if (r.status !== "failed") {
      await store.insert("activities", {
        id: newId(),
        contactId: c.id,
        kind: "Email",
        note: `${r.status === "simulated" ? "[Test mode, not sent] " : ""}Designed email: "${personalize(design.subject, ctx)}"`,
        date: todayToronto(),
        createdAt: nowIso(),
      });
      if (r.status === "sent") await store.update("contacts", c.id, { lastContactedAt: nowIso() });
    }
  }
  return result;
}
