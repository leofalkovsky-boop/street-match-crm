import { describe, expect, it } from "vitest";
import { systemPrompt } from "@/lib/assistant/prompt";
import { DEFAULT_SETTINGS, type Contact } from "@/lib/types";
import { GOALS } from "@/lib/outreach-goals";

describe("Ava's prompt for conversations Leo starts", () => {
  it("leads with Leo's goal and what's on file", () => {
    const c = { id: "1", name: "Dianne Lister", qualification: { _outreach: GOALS.mortgage.goal }, mortgage: { lender: "MCAP", maturityDate: "2026-10-12" } } as Contact;
    const p = systemPrompt(DEFAULT_SETTINGS, c, "sms");
    expect(p).toContain("started this conversation himself");
    expect(p).toContain("Mortgage check-in");
    expect(p).toContain("- lender: MCAP");
    expect(p).not.toContain("_outreach");
    expect(p).toContain("Never claim to be human");
  });
  it("is unchanged for ordinary leads", () => {
    const p = systemPrompt(DEFAULT_SETTINGS, { id: "2", name: "Sam" } as Contact, "sms");
    expect(p).toContain("Your job: welcome");
    expect(p).not.toContain("started this conversation");
  });
});
