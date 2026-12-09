import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { FileStore } from "@/lib/db/file-store";
import { setStore, getStore } from "@/lib/db";
import { createLead } from "@/lib/leads";
import { receive } from "@/lib/assistant/engine";
import { runFollowUps, runStreetMatch } from "@/lib/jobs";
import { loadSampleData } from "@/lib/seed";

const dir = mkdtempSync(path.join(tmpdir(), "crm-test-"));
let n = 0;

beforeEach(() => {
  delete process.env.ANTHROPIC_API_KEY; // demo mode
  delete process.env.LIVE_SENDING;
  setStore(new FileStore(path.join(dir, `db-${n++}.json`)));
  vi.useRealTimers();
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function thread(conversationId: string) {
  return (await getStore().list("messages", { conversationId })).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

describe("AI assistant (demo mode)", () => {
  it("greets a new email lead, qualifies them and hands off when ready", async () => {
    const { contact, conversationId } = await createLead({ name: "Sarah Chen", email: "sarah@example.com", source: "Website lead", consent: false });
    expect(conversationId).toBeTruthy();
    let msgs = await thread(conversationId!);
    expect(msgs[0].body).toMatch(/Hi Sarah, it's Ava, Leo Falkovsky's assistant/);
    expect(msgs[0].body).toMatch(/STOP/); // CASL: opt-out in the first message
    expect(msgs[0].status).toBe("simulated"); // nothing sent for real in tests

    for (const answer of ["We want to buy", "Within 2 months", "Barrie south end", "$800k to $900k", "Yes we're pre-approved", "No", "Evenings by phone"]) {
      await receive(conversationId!, answer);
    }
    const c = (await getStore().get("contacts", contact.id))!;
    expect(c.qualification).toMatchObject({ intent: "buy", timeline: "Within 2 months", areas: "Barrie south end", preApproved: "yes", homeToSell: "no" });
    expect(c.score).toBe("hot");
    const conv = (await getStore().get("conversations", conversationId!))!;
    expect(conv.aiStatus).toBe("handed_off");
    msgs = await thread(conversationId!);
    expect(msgs.some((m) => m.author === "system" && /Handed to Leo/.test(m.body))).toBe(true);
  });

  it("hands a showing request straight to Leo and only acknowledges after that", async () => {
    const { conversationId } = await createLead({ name: "Priya", email: "p@example.com", source: "Website lead", consent: false });
    await receive(conversationId!, "Can we see the house on Saturday?");
    const conv = (await getStore().get("conversations", conversationId!))!;
    expect(conv.aiStatus).toBe("handed_off");
    expect(conv.handoffReason).toBe("Wants a showing");
    expect((await getStore().get("contacts", conv.contactId))!.score).toBe("hot");
    const before = (await thread(conversationId!)).length;
    await receive(conversationId!, "Hello?");
    const after = await thread(conversationId!);
    // The lead's message is logged and Ava only acknowledges; she doesn't resume qualifying.
    expect(after.length).toBe(before + 2);
    expect(after.at(-1)!.model).toBe("waiting");
    expect((await getStore().get("conversations", conversationId!))!.aiStatus).toBe("handed_off");
  });

  it("honours STOP immediately and blocks later messages", async () => {
    const { contact, conversationId } = await createLead({ name: "Tom", email: "t@example.com", source: "Website lead", consent: false });
    await receive(conversationId!, "STOP");
    const c = (await getStore().get("contacts", contact.id))!;
    expect(c.unsubscribedAt).toBeTruthy();
    const msgs = await thread(conversationId!);
    expect(msgs.at(-1)!.body).toMatch(/unsubscribed/);
    // A returning form submission doesn't restart messages.
    const again = await createLead({ name: "Tom", email: "t@example.com", source: "Website lead", consent: false });
    expect(again.isNew).toBe(false);
    expect(again.conversationId).toBeUndefined();
  });

  it("texts only with express consent, otherwise emails", async () => {
    const withConsent = await createLead({ name: "A", phone: "705-555-0101", email: "a@example.com", source: "x", consent: true });
    const without = await createLead({ name: "B", phone: "705-555-0102", email: "b@example.com", source: "x", consent: false });
    expect((await getStore().get("conversations", withConsent.conversationId!))!.channel).toBe("sms");
    expect((await getStore().get("conversations", without.conversationId!))!.channel).toBe("email");
  });

  it("de-duplicates leads by email or phone", async () => {
    const a = await createLead({ name: "Dana", phone: "(705) 555-0199", source: "x", consent: false, email: "dana@example.com" });
    const b = await createLead({ name: "Dana R", phone: "+1 705 555 0199", source: "x", consent: false });
    expect(b.contact.id).toBe(a.contact.id);
    expect(await getStore().list("contacts")).toHaveLength(1);
  });

  it("holds automatic texts during quiet hours", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-10T03:30:00Z"), toFake: ["Date"] }); // 10:30 pm Toronto
    const { conversationId } = await createLead({ name: "Night Owl", phone: "705-555-0123", source: "x", consent: true });
    const first = (await thread(conversationId!))[0];
    expect(first.status).toBe("queued");
    expect(first.scheduledFor).toBe("2026-12-10T14:00:00.000Z");
  });

  it("follows up after a day of silence, at most three times", async () => {
    const { conversationId } = await createLead({ name: "Quiet", email: "q@example.com", source: "x", consent: false });
    vi.useFakeTimers({ now: new Date(Date.now() + 1.1 * 86_400_000), toFake: ["Date"] });
    expect(await runFollowUps()).toBe(1);
    expect(await runFollowUps()).toBe(0); // next one waits two more days
    expect((await getStore().get("conversations", conversationId!))!.followUpsSent).toBe(1);
  });
});

describe("Street Match job", () => {
  it("records each listing/contact match once", async () => {
    await loadSampleData();
    const first = await runStreetMatch(5);
    expect(first.length).toBeGreaterThan(0);
    const second = await runStreetMatch(5);
    expect(second).toHaveLength(0);
  });
});

describe("fixes from Leo's test chat", () => {
  it("treats 'can I view a few homes?' as a showing request", async () => {
    const { conversationId } = await createLead({ name: "Leo", email: "l@example.com", source: "x", consent: false });
    await receive(conversationId!, "hi can I view a few homes?");
    expect((await getStore().get("conversations", conversationId!))!.handoffReason).toBe("Wants a showing");
  });

  it("keeps qualifying when someone mentions needing a mortgage, and tells Leo", async () => {
    const { contact, conversationId } = await createLead({ name: "Leo", email: "l2@example.com", source: "x", consent: false });
    await receive(conversationId!, "both");
    await receive(conversationId!, "also need a mortgage");
    const conv = (await getStore().get("conversations", conversationId!))!;
    expect(conv.aiStatus).toBe("active");
    const c = (await getStore().get("contacts", contact.id))!;
    expect(c.qualification.needsMortgage).toBe("yes");
    expect(c.qualification.timeline).toBeUndefined(); // not saved as a timeline
    const last = (await thread(conversationId!)).at(-1)!;
    expect(last.body).toMatch(/licensed mortgage broker/);
    expect(last.body).toMatch(/when are you hoping/);
    await receive(conversationId!, "can you help with mortgage?");
    expect((await getStore().get("conversations", conversationId!))!.aiStatus).toBe("active");
  });

  it("never goes silent after handing off: acknowledges each new message", async () => {
    const { conversationId } = await createLead({ name: "Leo", email: "l3@example.com", source: "x", consent: false });
    await receive(conversationId!, "What rates are you seeing?");
    expect((await getStore().get("conversations", conversationId!))!.aiStatus).toBe("handed_off");
    await receive(conversationId!, "springwater to buy and sell");
    await receive(conversationId!, "still there?");
    const msgs = await thread(conversationId!);
    const last = msgs.at(-1)!;
    expect(last.direction).toBe("out");
    expect(last.body).toMatch(/still here/i);
    // Only one reminder to Leo within 10 minutes (plus the original handoff note).
    expect(msgs.filter((m) => m.author === "system").length).toBe(1);
  });

  it("stays quiet when Leo has taken over himself", async () => {
    const { conversationId } = await createLead({ name: "Leo", email: "l4@example.com", source: "x", consent: false });
    await getStore().update("conversations", conversationId!, { aiStatus: "paused" });
    await receive(conversationId!, "hello?");
    expect((await thread(conversationId!)).at(-1)!.direction).toBe("in");
  });
});
