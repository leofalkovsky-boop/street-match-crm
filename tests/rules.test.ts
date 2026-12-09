import { describe, expect, it } from "vitest";
import { draftProblem, fitSms, handoffReason, isOptOut, quietHoursDelay, scoreFromTimeline, SMS_MAX, torontoHour } from "@/lib/assistant/rules";
import { matchContacts } from "@/lib/street-match";
import type { Contact, Listing } from "@/lib/types";

describe("opt-out", () => {
  it.each(["STOP", "stop", "Unsubscribe", "arrêt", "please stop texting me", "Remove me from your list"])("treats %j as opt-out", (t) => {
    expect(isOptOut(t)).toBe(true);
  });
  it.each(["Don't stop the search, we love it", "We stopped by the open house", "yes"])("does not treat %j as opt-out", (t) => {
    expect(isOptOut(t)).toBe(false);
  });
});

describe("handoff triggers", () => {
  it("hands off showings, valuations, rates and call requests", () => {
    expect(handoffReason("Can we see the house on Saturday?")).toBe("Wants a showing");
    expect(handoffReason("What's my home worth?")).toBe("Wants a valuation or to list");
    expect(handoffReason("What rates are you seeing?")).toBe("Mortgage or financing question");
    expect(handoffReason("Do I need a pre-approval first?")).toBe("Mortgage or financing question");
    expect(handoffReason("Can you call me tomorrow?")).toBe("Asked for Leo or a call");
    expect(handoffReason("I'm a realtor with a buyer")).toBe("Another agent or lender");
  });
  it("does not hand off ordinary answers", () => {
    expect(handoffReason("We're pre-approved already")).toBeNull();
    expect(handoffReason("Buying, probably in the spring")).toBeNull();
    expect(handoffReason("Barrie or Innisfil, 3 bedrooms")).toBeNull();
  });
});

describe("draft checks", () => {
  it("blocks steering and value opinions", () => {
    expect(draftProblem("It's a safe neighbourhood with lots of families")).not.toBeNull();
    expect(draftProblem("Your home is worth $900,000")).not.toBeNull();
    expect(draftProblem("You'll be approved, no problem")).not.toBeNull();
  });
  it("allows normal replies", () => {
    expect(draftProblem("Great! What price range are you thinking about?")).toBeNull();
  });
});

describe("SMS length and quiet hours", () => {
  it("trims long texts", () => {
    const long = "This is a sentence that goes on. ".repeat(20);
    expect(fitSms(long).length).toBeLessThanOrEqual(SMS_MAX);
  });
  it("lets texts out during the day and holds them at night until 9 am Toronto time", () => {
    expect(quietHoursDelay(new Date("2026-12-09T17:00:00Z"))).toBeNull(); // 12 pm EST
    const later = quietHoursDelay(new Date("2026-12-10T03:30:00Z")); // 10:30 pm EST
    expect(later).not.toBeNull();
    expect(torontoHour(later!)).toBe(9);
    expect(later!.toISOString()).toBe("2026-12-10T14:00:00.000Z");
  });
});

describe("lead score from timeline", () => {
  it.each([
    ["ASAP", "hot"],
    ["in 2 months", "hot"],
    ["this spring", "hot"],
    ["maybe 6 months", "warm"],
    ["later this year", "warm"],
    ["next year", "nurture"],
    ["just browsing", "nurture"],
  ])("%j is %s", (t, s) => expect(scoreFromTimeline(t)).toBe(s));
});

describe("Street Match", () => {
  const listing: Listing = { id: "l1", address: "101 Sample Way", lat: 44.3497, lng: -79.6655, status: "active", listedAt: "2026-12-09", source: "sample" };
  const c = (id: string, lat: number, lng: number, extra: Partial<Contact> = {}): Contact => ({
    id, name: id, lat, lng, stage: "Sphere", source: "x", score: "unknown", qualification: {}, createdAt: "2026-01-01", ...extra,
  });
  it("finds nearby contacts nearest first and skips far, opted-out and same-address contacts", () => {
    const hits = matchContacts(
      listing,
      [
        c("near", 44.3521, -79.6702),
        c("nearer", 44.3500, -79.6660),
        c("far", 44.4446, -79.7318),
        c("optedOut", 44.3510, -79.6650, { unsubscribedAt: "2026-01-01" }),
        c("owner", 44.3497, -79.6655, { address: "101 sample way" }),
        c("noLocation", NaN, NaN, { lat: undefined, lng: undefined }),
      ],
      5,
    );
    expect(hits.map((h) => h.contact.id)).toEqual(["nearer", "near"]);
    expect(hits[1].distanceMi).toBeGreaterThan(0.2);
    expect(hits[1].distanceMi).toBeLessThan(0.5);
  });
  it("uses a contact's own radius when set", () => {
    const hits = matchContacts(listing, [c("tight", 44.3700, -79.6655, { matchRadiusMi: 1 })], 5);
    expect(hits).toHaveLength(0);
  });
});
