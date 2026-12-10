import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw Object.assign(new Error("REDIRECT"), { url }); } }));

import { renderEmail } from "@/lib/email/render";
import { TEMPLATES } from "@/lib/email/templates";
import { contactFromToken, unsubscribeToken } from "@/lib/email/unsubscribe";
import { EmailDesignInput } from "@/lib/email/schema";
import { canEmail, sendToContacts } from "@/lib/email/send";
import { FileStore } from "@/lib/db/file-store";
import { getStore, setStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { DEFAULT_SETTINGS, type Contact } from "@/lib/types";

const dir = mkdtempSync(path.join(tmpdir(), "crm-email-"));
let n = 0;
beforeEach(() => { delete process.env.LIVE_SENDING; setStore(new FileStore(path.join(dir, `db-${n++}.json`))); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const settings = { ...DEFAULT_SETTINGS, mailingAddress: "299 Lakeshore Dr, Barrie, ON" };

describe("email rendering", () => {
  it("produces email-safe HTML with personalization, escaping and the CASL footer", () => {
    const { html, text } = renderEmail(
      {
        subject: "Hi {first}",
        preheader: "Update for {address}",
        blocks: [
          { type: "header", id: "a", showPhoto: true },
          { type: "heading", id: "b", text: "Hello {first} <script>" },
          { type: "text", id: "c", text: "Line **bold**\n\nSecond para" },
          { type: "button", id: "d", label: "Go", url: "javascript:alert(1)" },
          { type: "listing", id: "e", listingId: "l1" },
          { type: "stats", id: "f", items: [{ label: "Avg price", value: "$865K" }] },
        ],
      },
      { settings, listings: { l1: { address: "101 Sample Way", price: 899000, beds: 4, baths: 3 } }, recipient: { name: "Sarah Chen", address: "12 Sample Cres" }, unsubscribeUrl: "https://crm.example/u/x" },
    );
    expect(html).toContain('width="600"');
    expect(html).toContain("Hello Sarah &lt;script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("101 Sample Way");
    expect(html).toContain("$899,000 · 4 bed · 3 bath");
    expect(html).toContain("Update for 12 Sample Cres");
    expect(html).toContain("299 Lakeshore Dr");
    expect(html).toContain("https://crm.example/u/x");
    expect(html).toContain("FSRA #13230");
    expect(text).toMatch(/Unsubscribe: https:\/\/crm\.example\/u\/x/);
  });

  it("every template validates and renders", () => {
    for (const t of TEMPLATES) {
      const d = t.make();
      expect(EmailDesignInput.safeParse(d).success, t.key).toBe(true);
      expect(renderEmail(d, { settings, listings: {} }).html.length).toBeGreaterThan(500);
    }
  });

  it("rejects unsafe links in saved designs", () => {
    const bad = { name: "x", subject: "", preheader: "", blocks: [{ type: "button", id: "a", label: "x", url: "javascript:alert(1)" }] };
    expect(EmailDesignInput.safeParse(bad).success).toBe(false);
  });
});

describe("unsubscribe links", () => {
  it("round-trip and can't be forged", () => {
    const t = unsubscribeToken("abc-123");
    expect(contactFromToken(t)).toBe("abc-123");
    const [idPart] = t.split(".");
    expect(contactFromToken(`${Buffer.from("someone-else").toString("base64url")}.${t.split(".")[1]}`)).toBeNull();
    expect(contactFromToken(`${idPart}.wrongsignature`)).toBeNull();
    expect(contactFromToken("garbage")).toBeNull();
  });
});

describe("sending", () => {
  const contact = (extra: Partial<Contact>): Contact => ({
    id: newId(), name: "Test Person", email: "t@example.com", stage: "Past client", source: "x", score: "unknown", qualification: {}, createdAt: nowIso(), ...extra,
  });

  it("only emails people with consent, and logs it on their timeline (test mode)", async () => {
    const yes = contact({ consentEmail: "express" });
    const implied = contact({ consentEmail: "implied", email: "i@example.com" });
    const none = contact({ consentEmail: "none", email: "n@example.com" });
    const unsub = contact({ consentEmail: "express", unsubscribedAt: nowIso(), email: "u@example.com" });
    for (const c of [yes, implied, none, unsub]) await getStore().insert("contacts", c);
    expect([yes, implied, none, unsub].map(canEmail)).toEqual([true, true, false, false]);
    const design = { id: "d1", name: "x", subject: "Hi {first}", preheader: "", blocks: TEMPLATES[0].make().blocks, createdAt: nowIso(), updatedAt: nowIso() };
    const r = await sendToContacts(design, [yes.id, implied.id, none.id, unsub.id]);
    expect(r).toEqual({ sent: 0, simulated: 2, skipped: 2, failed: 0 });
    const acts = await getStore().list("activities");
    expect(acts.map((a) => a.contactId).sort()).toEqual([yes.id, implied.id].sort());
    expect(acts[0].note).toMatch(/Test mode, not sent.*Hi Test/);
  });
});
