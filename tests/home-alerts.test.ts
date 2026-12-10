import { describe, expect, it } from "vitest";
import { addressParts, eventsFor, inArea, isDue, alertEmailText } from "@/lib/home-alerts";
import type { HomeAlert, Listing } from "@/lib/types";

const alert = (x: Partial<HomeAlert> = {}): HomeAlert => ({ id: "a", address: "24 Buckthorn Road, Thornhill", area: "street", frequency: "daily", events: ["new", "sold", "price"], active: true, createdAt: "2026-01-01", lat: 43.8, lng: -79.42, ...x });
const listing = (x: Partial<Listing>): Listing => ({ id: "l", address: "30 Buckthorn Rd", city: "Thornhill", status: "active", listedAt: "2026-12-09T00:00:00Z", source: "sample", price: 1500000, ...x });

describe("Street Match alerts", () => {
  it("reads street names loosely", () => {
    expect(addressParts("24 Buckthorn Road, Thornhill").street).toBe(addressParts("30 BUCKTHORN RD, thornhill").street);
    expect(addressParts("12-5 Quance St , Barrie")).toMatchObject({ number: "5", city: "barrie" });
  });

  it("matches the same street but not their own home or another city", () => {
    expect(inArea(alert(), listing({}))).toBe(true);
    expect(inArea(alert(), listing({ address: "24 Buckthorn Rd" }))).toBe(false);
    expect(inArea(alert(), listing({ city: "Barrie" }))).toBe(false);
  });

  it("matches a radius in km", () => {
    const near = listing({ address: "1 Other St", lat: 43.805, lng: -79.42 });
    const far = listing({ address: "1 Other St", lat: 43.9, lng: -79.42 });
    expect(inArea(alert({ area: "radius", radiusKm: 1 }), near)).toBe(true);
    expect(inArea(alert({ area: "radius", radiusKm: 1 }), far)).toBe(false);
  });

  it("matches the same building for condos", () => {
    const a = alert({ area: "building", address: "8 York St, Toronto" });
    expect(inArea(a, listing({ address: "8 York St", city: "Toronto" }))).toBe(true);
    expect(inArea(a, listing({ address: "10 York St", city: "Toronto" }))).toBe(false);
  });

  it("collects new, sold and price-change events since the last send", () => {
    const ls = [
      listing({ id: "n" }),
      listing({ id: "s", address: "40 Buckthorn Rd", status: "sold", listedAt: "2026-10-01", soldAt: "2026-12-09", soldPrice: 1400000 }),
      listing({ id: "p", address: "50 Buckthorn Rd", listedAt: "2026-10-01", priceChangedAt: "2026-12-09", previousPrice: 1600000 }),
      listing({ id: "old", address: "60 Buckthorn Rd", listedAt: "2026-10-01" }),
    ];
    const ev = eventsFor(alert(), ls, "2026-12-01");
    expect(ev.map((e) => e.event).sort()).toEqual(["new", "price", "sold"]);
    expect(eventsFor(alert({ events: ["sold"] }), ls, "2026-12-01").map((e) => e.event)).toEqual(["sold"]);
    const mail = alertEmailText({ name: "Anna Petrova" }, alert(), ev, "Leo Falkovsky");
    expect(mail.subject).toBe("3 updates on your street");
    expect(mail.body).toContain("was $1,600,000");
  });

  it("respects frequency and pauses", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(isDue(alert({ lastSentAt: "2026-12-09T10:00:00Z" }), now)).toBe(true);
    expect(isDue(alert({ frequency: "weekly", lastSentAt: "2026-12-09T10:00:00Z" }), now)).toBe(false);
    expect(isDue(alert({ active: false }), now)).toBe(false);
  });
});

import { describeGeocodioKey, withProvince } from "@/lib/geo";
describe("geocoding helpers", () => {
  it("adds Ontario only when missing", () => {
    expect(withProvince("24 Buckthorn Road, Thornhill")).toBe("24 Buckthorn Road, Thornhill, ON");
    expect(withProvince("5 Quance St, Barrie, ON")).toBe("5 Quance St, Barrie, ON");
    expect(withProvince("5 Quance St, Barrie L4N 1A1")).toBe("5 Quance St, Barrie L4N 1A1");
    expect(withProvince("3595 Pederson Cres, Regina, SK")).toContain("SK");
  });
  it("describes a key without showing it", () => {
    expect(describeGeocodioKey("sk_live_abc")).toContain("other characters");
    expect(describeGeocodioKey("a".repeat(40))).toBe("40 characters, letters a-f and digits only");
  });
});
