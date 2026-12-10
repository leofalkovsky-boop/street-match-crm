import "server-only";
import { z } from "zod";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { geocode } from "@/lib/geo";
import { alertLeo, toE164 } from "@/lib/channels";
import { startConversation } from "@/lib/assistant/engine";
import type { Channel, Contact } from "@/lib/types";

export const LeadInput = z
  .object({
    name: z.string().trim().min(1).max(120),
    email: z.email().max(200).optional().or(z.literal("")),
    phone: z.string().trim().max(40).optional().or(z.literal("")),
    address: z.string().trim().max(200).optional(),
    postal: z.string().trim().max(10).optional(),
    message: z.string().trim().max(2000).optional(),
    source: z.string().trim().max(60).default("Website lead"),
    /** Home Buyer, Home Seller, Rental, Landlord… (decides which drip starts) */
    leadType: z.string().trim().max(60).optional(),
    sourcePage: z.string().trim().max(300).optional(),
    /** The visitor ticked "I agree to receive texts/emails from Leo". Required for automatic texts (CASL). */
    consent: z.boolean().default(false),
    /** Honeypot: real people never fill this hidden field. */
    website: z.string().max(0).optional().or(z.literal("")),
  })
  .refine((d) => d.email || d.phone, { message: "Email or phone is required" });
export type LeadInput = z.infer<typeof LeadInput>;

const digits = (p?: string) => (p ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");

export async function findContact(email?: string, phone?: string): Promise<Contact | null> {
  const all = await getStore().list("contacts");
  const e = email?.trim().toLowerCase();
  const p = digits(phone);
  return all.find((c) => (e && c.email?.toLowerCase() === e) || (p.length >= 10 && digits(c.phone) === p)) ?? null;
}

/** Which channel the assistant should use for a new lead. */
export function pickChannel(c: Pick<Contact, "phone" | "email" | "consentSms">): Channel | null {
  if (c.phone && toE164(c.phone) && c.consentSms && c.consentSms !== "none") return "sms";
  if (c.email) return "email";
  return null;
}

export async function createLead(input: LeadInput, channelOverride?: Channel, chatSessionId?: string) {
  const store = getStore();
  const s = await store.getSettings();
  const consent = input.consent ? "express" : "implied";
  // A web inquiry gives implied consent to reply about that inquiry; texts need the express tick-box.
  let contact = await findContact(input.email || undefined, input.phone || undefined);
  const isNew = !contact;
  if (!contact) {
    const geo = await geocode(input.address, input.postal);
    contact = await store.insert("contacts", {
      id: newId(),
      name: input.name,
      email: input.email || undefined,
      phone: input.phone || undefined,
      address: input.address,
      postal: input.postal?.toUpperCase(),
      lat: geo?.lat,
      lng: geo?.lng,
      geoQuality: geo?.quality,
      stage: "New lead",
      source: input.source,
      sourcePage: input.sourcePage,
      score: "unknown",
      qualification: {},
      consentEmail: consent,
      consentSms: input.consent ? "express" : "none",
      consentSource: input.sourcePage ?? input.source,
      consentDate: nowIso(),
      notes: input.message,
      leadType: input.leadType,
      createdAt: nowIso(),
    });
  } else if (input.message) {
    contact = await store.update("contacts", contact.id, {
      notes: [contact.notes, `${new Date().toLocaleDateString("en-CA")}: ${input.message}`].filter(Boolean).join("\n"),
      ...(input.consent ? { consentSms: "express" as const, consentDate: nowIso() } : {}),
    });
  }

  const channel = channelOverride ?? pickChannel(contact);
  let conversationId: string | undefined;
  if (channel && !contact.unsubscribedAt) {
    const existing = (await store.list("conversations", { contactId: contact.id, channel })).find((c) => c.aiStatus !== "off");
    if (existing && channel !== "chat") {
      conversationId = existing.id;
    } else {
      const conv = await startConversation(contact, channel, undefined, chatSessionId);
      conversationId = conv.id;
    }
  }

  // With no assistant conversation, the matching drip starts now (otherwise after the assistant's follow-ups).
  if (isNew && !conversationId) {
    const { autoStartDrip } = await import("@/lib/drips");
    await autoStartDrip(contact);
  }

  await alertLeo(
    s,
    `${isNew ? "New lead" : "Returning lead"}: ${contact.name} via ${input.source}${input.message ? `: "${input.message.slice(0, 120)}"` : ""}. ${contact.phone ?? ""} ${contact.email ?? ""}`.trim(),
  );
  return { contact, conversationId, isNew };
}
