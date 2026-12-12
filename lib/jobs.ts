import "server-only";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { alertLeo } from "@/lib/channels";
import { flushQueued } from "@/lib/assistant/engine";
import { matchContacts } from "@/lib/street-match";
import { geocode } from "@/lib/geo";
import { deliver } from "@/lib/channels";

const DAY = 86_400_000;
const FOLLOW_UP_DAYS = [1, 3, 7];

/** Find new Street Match hits for listings added in the last `days` days. Returns the new matches. */
export async function runStreetMatch(days = 2) {
  const store = getStore();
  const s = await store.getSettings();
  const since = Date.now() - days * DAY;
  const listings = (await store.list("listings", { status: "active" })).filter((l) => new Date(l.listedAt).getTime() >= since);
  const contacts = await store.list("contacts");
  const existing = new Set((await store.list("street_matches")).map((m) => `${m.listingId}:${m.contactId}`));
  const created = [];
  for (let l of listings) {
    if (l.lat == null) {
      const g = await geocode(l.address, l.postal);
      if (!g) continue;
      l = await store.update("listings", l.id, { lat: g.lat, lng: g.lng });
    }
    for (const hit of matchContacts(l, contacts, s.defaultRadiusMi)) {
      const key = `${l.id}:${hit.contact.id}`;
      if (existing.has(key)) continue;
      existing.add(key);
      created.push(
        await store.insert("street_matches", {
          id: newId(),
          listingId: l.id,
          contactId: hit.contact.id,
          distanceMi: Math.round(hit.distanceMi * 10) / 10,
          createdAt: nowIso(),
        }),
      );
    }
  }
  return created;
}

/** Morning digest of Street Match hits not yet contacted or dismissed. */
export async function sendDigest() {
  const store = getStore();
  const s = await store.getSettings();
  const open = (await store.list("street_matches")).filter((m) => !m.contactedAt && !m.dismissedAt && Date.now() - new Date(m.createdAt).getTime() < 2 * DAY);
  if (!open.length) return 0;
  const lines: string[] = [];
  for (const m of open.slice(0, 12)) {
    const c = await store.get("contacts", m.contactId);
    const l = await store.get("listings", m.listingId);
    if (c && l) lines.push(`${c.name} lives ${m.distanceMi} mi from ${l.address}${l.price ? `, listed at $${l.price.toLocaleString("en-CA")}` : ""}`);
  }
  await alertLeo(s, `Street Match: ${open.length} neighbour${open.length > 1 ? "s" : ""} to call today.\n${lines.join("\n")}${process.env.APP_URL ? `\n${process.env.APP_URL}/street-match` : ""}`);
  return open.length;
}

/** Gentle follow-ups after 1, 3 and 7 days of silence from a lead the assistant is talking to. */
export async function runFollowUps() {
  const store = getStore();
  const s = await store.getSettings();
  if (!s.assistantEnabled) return 0;
  let sent = 0;
  for (const conv of await store.list("conversations", { aiStatus: "active" })) {
    if (conv.channel === "chat" || conv.followUpsSent >= FOLLOW_UP_DAYS.length) continue;
    const msgs = (await store.list("messages", { conversationId: conv.id })).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const last = msgs.filter((m) => m.author !== "system").at(-1);
    if (!last || last.direction !== "out") continue;
    const waitDays = FOLLOW_UP_DAYS[conv.followUpsSent] - (conv.followUpsSent ? FOLLOW_UP_DAYS[conv.followUpsSent - 1] : 0);
    if (Date.now() - new Date(last.createdAt).getTime() < waitDays * DAY) continue;
    const contact = await store.get("contacts", conv.contactId);
    if (!contact || contact.unsubscribedAt) continue;
    const first = contact.name.split(" ")[0] || "there";
    const text = [
      `Hi ${first}, just checking in. Happy to help whenever you're ready. Any questions about the market I can answer?`,
      `Hi ${first}, ${s.assistantName} here again. If it's easier, ${s.agentName.split(" ")[0]} can give you a quick call. What time works?`,
      `Hi ${first}, I'll stop checking in for now, but ${s.agentName.split(" ")[0]} is here whenever you need anything about buying or selling.`,
    ][conv.followUpsSent];
    const r = await deliver(conv.channel, contact, text, s);
    await store.insert("messages", { id: newId(), conversationId: conv.id, direction: "out", author: "ai", channel: conv.channel, body: text, status: r.status, statusNote: r.note, model: "follow-up", createdAt: nowIso() });
    await store.update("conversations", conv.id, { followUpsSent: conv.followUpsSent + 1, updatedAt: nowIso() });
    sent++;
    // After the assistant's last follow-up, the lead moves onto the drip for their kind (buyer, seller, renter, landlord).
    if (conv.followUpsSent + 1 >= FOLLOW_UP_DAYS.length) {
      const { autoStartDrip } = await import("@/lib/drips");
      await autoStartDrip(contact);
    }
  }
  return sent;
}

/**
 * Street Match alerts to homeowners: what listed, sold or changed price near them since their last alert.
 * Only to contacts with email consent who haven't unsubscribed (CASL); nothing is sent unless LIVE_SENDING=true.
 */
export async function runHomeAlerts(now = new Date()) {
  const store = getStore();
  const s = await store.getSettings();
  const listings = await store.list("listings");
  if (!listings.some((l) => l.source === "feed")) return { sent: 0, reason: "No MLS feed yet" };
  const { eventsFor, isDue, alertEmailText } = await import("@/lib/home-alerts");
  const { canEmail } = await import("@/lib/email/send");
  const { sendEmail } = await import("@/lib/channels");
  const { unsubscribeUrl, evaluationUrl } = await import("@/lib/email/unsubscribe");
  let sent = 0;
  for (const c of await store.list("contacts")) {
    if (!c.homeAlerts?.some((a) => a.active) || !canEmail(c)) continue;
    let changed = false;
    const alerts = [];
    for (const a of c.homeAlerts) {
      if (!isDue(a, now)) {
        alerts.push(a);
        continue;
      }
      const since = a.lastSentAt ?? new Date(now.getTime() - (a.frequency === "weekly" ? 7 : 1) * DAY).toISOString();
      const items = eventsFor(a, listings, since);
      if (!items.length) {
        alerts.push(a);
        continue;
      }
      const { subject, body } = alertEmailText(c, a, items, s.agentName, evaluationUrl(c.id, items[0].listing.id));
      const footer = `\n\n--\n${s.agentName}, ${s.agentTitle}\n${s.brokerage}${s.mailingAddress ? `\n${s.mailingAddress}` : ""}\n${s.agentEmail}\nStop these alerts: ${unsubscribeUrl(c.id)}`;
      const r = await sendEmail(c.email!, subject, body + footer, s);
      if (r.status === "failed") {
        alerts.push(a);
        continue;
      }
      sent++;
      changed = true;
      alerts.push({ ...a, lastSentAt: now.toISOString() });
      await store.insert("activities", { id: newId(), contactId: c.id, kind: "Email", note: `${r.status === "simulated" ? "[Test mode, not sent] " : ""}Street Match alert: ${subject}`, date: now.toISOString().slice(0, 10), createdAt: nowIso() });
    }
    if (changed) await store.update("contacts", c.id, { homeAlerts: alerts });
  }
  return { sent };
}

export async function runScheduled() {
  return {
    queuedSent: await flushQueued(),
    followUps: await runFollowUps(),
    newMatches: (await runStreetMatch()).length,
    homeAlerts: await runHomeAlerts(),
    drips: await (await import("@/lib/drips")).runDripSends(),
  };
}
