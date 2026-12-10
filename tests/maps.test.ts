import { describe, expect, it } from "vitest";
import { earthUrl, embedUrl, placeQuery, streetViewUrl } from "@/lib/maps";

describe("maps", () => {
  it("adds Ontario when no province is given", () => {
    expect(placeQuery({ address: "5 Quance St, Barrie" })).toBe("5 Quance St, Barrie, ON");
    expect(placeQuery({ address: "8 Macallister Ct Barrie ON L4N 7M6" })).toBe("8 Macallister Ct Barrie ON L4N 7M6");
  });
  it("builds Google links", () => {
    expect(embedUrl({ address: "5 Quance St, Barrie" }, "satellite")).toContain("t=k");
    expect(earthUrl({ address: "5 Quance St, Barrie" })).toBe("https://earth.google.com/web/search/5%20Quance%20St%2C%20Barrie%2C%20ON");
    expect(streetViewUrl({ address: "x", lat: 44.4, lng: -79.7 })).toContain("viewpoint=44.4,-79.7");
  });
});
