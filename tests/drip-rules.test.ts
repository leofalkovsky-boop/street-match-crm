import { describe, expect, it } from "vitest";
import { canAutoSendNow, leadKind, smsWithId } from "@/lib/drip-rules";
import { STARTERS } from "@/lib/campaigns";

describe("leadKind", () => {
  it("maps lead types to drip audiences", () => {
    expect(leadKind("Home Buyer")).toBe("buyer");
    expect(leadKind("First Time Buyer")).toBe("buyer");
    expect(leadKind("Home Seller")).toBe("seller");
    expect(leadKind("HomeWorth valuation")).toBe("seller");
    expect(leadKind("Rental")).toBe("renter");
    expect(leadKind("Tenant")).toBe("renter");
    expect(leadKind("Landlord")).toBe("landlord");
    expect(leadKind("Investor")).toBe("landlord");
    expect(leadKind("Other")).toBeUndefined();
    expect(leadKind(undefined, "Active seller")).toBe("seller");
  });
});

describe("sending window", () => {
  it("sends on weekdays from 10 am to 7 pm Toronto time only", () => {
    expect(canAutoSendNow(new Date("2026-12-10T15:00:00Z"))).toBe(true); // Thu 10:00 EST
    expect(canAutoSendNow(new Date("2026-12-10T14:30:00Z"))).toBe(false); // Thu 9:30
    expect(canAutoSendNow(new Date("2026-12-11T00:30:00Z"))).toBe(false); // Thu 7:30 pm
    expect(canAutoSendNow(new Date("2026-12-12T16:00:00Z"))).toBe(false); // Saturday
  });
});

describe("texts", () => {
  it("identify Leo and the brokerage and offer STOP", () => {
    expect(smsWithId("Hi Sam, new homes for you.", "Leo Falkovsky", "RE/MAX Hallmark Chay Realty, Brokerage")).toBe(
      "Hi Sam, new homes for you. – Leo Falkovsky, RE/MAX Hallmark Chay Realty. Reply STOP to opt out.",
    );
  });
});

describe("ready-made drips", () => {
  it("cover buyers, sellers, renters and landlords, one each", () => {
    const kinds = STARTERS.flatMap((s) => s.leadTypes ?? []);
    expect(kinds.sort()).toEqual(["buyer", "landlord", "renter", "seller"]);
  });
  it("never auto-send calls and keep texts short", () => {
    for (const s of STARTERS)
      for (const st of s.steps) {
        if (st.channel === "call") expect(st.auto).toBeFalsy();
        if (st.channel === "text") expect(st.body.length).toBeLessThan(200);
      }
  });
});
