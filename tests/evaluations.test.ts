import { describe, expect, it } from "vitest";
import { alertEmailText, evaluationCta } from "@/lib/home-alerts";
import { contactFromEvaluationToken, contactFromToken, evaluationToken, evaluationUrl, unsubscribeToken } from "@/lib/email/unsubscribe";
import { evalConfirmation, evalTaskNotes, evalTaskTitle, EVAL_TASK_PREFIX } from "@/lib/evaluations";
import type { Contact, HomeAlert, Listing } from "@/lib/types";

const contact = (x: Partial<Contact> = {}) => ({ id: "c1", name: "Sarah Chen", address: "24 Elm St, Barrie", stage: "Past client", ...x }) as Contact;
const listing = { id: "l1", address: "30 Elm St", status: "active", listedAt: "2026-12-09", source: "feed", price: 849000 } as Listing;

describe("Free home evaluation links", () => {
  it("signs a token per purpose, so an evaluation link can't unsubscribe anyone (and vice versa)", () => {
    const t = evaluationToken("c1");
    expect(contactFromEvaluationToken(t)).toBe("c1");
    expect(contactFromToken(t)).toBeNull();
    expect(contactFromEvaluationToken(unsubscribeToken("c1"))).toBeNull();
    expect(contactFromEvaluationToken(t.split(".")[0] + ".forged")).toBeNull();
  });

  it("links to the evaluation page with the listing that prompted it", () => {
    expect(evaluationUrl("c1", "l1")).toMatch(/\/v\/[^/?]+\?l=l1$/);
  });

  it("puts the one-click ask in alert emails, falling back to 'just reply'", () => {
    const alert = { id: "a", address: "24 Elm St, Barrie", area: "street", frequency: "daily", events: ["new"], active: true, createdAt: "2026-01-01" } as HomeAlert;
    const items = [{ event: "new" as const, listing, at: listing.listedAt }];
    const withLink = alertEmailText({ name: "Sarah Chen" }, alert, items, "Leo", "https://crm/v/abc");
    expect(withLink.body).toContain("Get your free home evaluation");
    expect(withLink.body).toContain("https://crm/v/abc");
    expect(alertEmailText({ name: "Sarah Chen" }, alert, items, "Leo").body).toContain("Just reply.");
    expect(evaluationCta()).not.toContain("http");
  });

  it("gives Leo the timing, the listing and the mortgage on the task", () => {
    const c = contact({ mortgage: { lender: "Manulife", product: "Manulife One", balance: 412000, maturityDate: "2027-05-01" } });
    const notes = evalTaskNotes(c, "soon", "New kitchen in 2024", listing);
    expect(evalTaskTitle(c).startsWith(EVAL_TASK_PREFIX)).toBe(true);
    expect(notes).toContain("Thinking of selling soon (hot: call today)");
    expect(notes).toContain("New kitchen in 2024");
    expect(notes).toContain("30 Elm St, listed at $849,000");
    expect(notes).toContain("balance $412,000, renews 2027-05-01");
    expect(evalTaskNotes(contact(), "curious", "", null)).not.toContain("hot");
  });

  it("confirms to the homeowner within 48 hours, by first name", () => {
    const m = evalConfirmation(contact(), "Leo Falkovsky", "REALTOR®", "RE/MAX");
    expect(m.body.startsWith("Hi Sarah,")).toBe(true);
    expect(m.body).toContain("within 48 hours");
  });
});
