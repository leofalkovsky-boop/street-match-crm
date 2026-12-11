import { describe, expect, it } from "vitest";
import { htmlToText, toHistory, torontoDay } from "@/lib/import/agentlocator-history";

const lookup = {
  LeadTypes: [{ Id: 3, Name: "Rental" }],
  CompanySources: [{ Id: 7, Name: "https://search.leofalkovsky.com/" }],
  Pipelines: [{ Id: 1, Name: "New Lead" }],
  LeadStatuses: [{ Id: 1, Name: "Open" }],
};

const raw = {
  guid: "13185176",
  profile: {
    leadInfo: { leadId: "13185176", fullName: "Jamie Test", email: "Jamie@Example.com", phoneNumber: "6475550000", pipelineStatus: 1, lastActiveDate: "2026-11-29T17:18:00Z", lastContactDate: "2026-12-11T16:00:00" },
    leadData: { LeadType: 3, Source: 7, Status: 1, RegisteredAtUTC: "2026-09-15T16:24:00" },
    leadTags: [{ id: 1, name: "S: Renting" }],
    leadAddresses: [{ StreetAddress: "12 Oak St", City: "Barrie", PostalCode: "L4M 1A1" }],
  },
  timeline: [
    { id: "a", type: "note", date: "2026-09-16T12:00:00Z", data: { id: 1, content: "<p>Wants <b>3 bed</b></p>", isSystem: false, isPinned: true, createdAt: "2026-09-16T12:00:00Z" } },
    { id: "b", type: "sms", date: "2026-09-15T16:30:00Z", data: { id: 2, content: "Hi Jamie", outbound: true, status: "Failed", isSentByBot: false } },
    { id: "c", type: "email", date: "2026-09-15T16:31:00Z", data: { id: 3, subject: "Ready to move?", body: "<div>Hello&nbsp;there</div>", direction: "outgoing", status: "Opened" } },
    { id: "d", type: "propertyViewed", date: "2026-11-29T17:18:00Z", data: { id: 4, mlsNumber: "S14218774", numberOfViews: 3 } },
    { id: "e", type: "pipelineChanged", date: "2026-10-01T10:00:00Z", data: { id: 5, oldValue: "New Lead", newValue: "Made contact" } },
    { id: "f", type: "somethingNew", date: "2026-10-02T10:00:00Z", data: { id: 6, label: "Opened app" } },
  ],
  propertyActivity: { Properties: [{ Address: "62 Summerset Drive", City: "Ardagh, Barrie", MLSNumber: "S14218774", Views: 3, Price: 3150, LastViewDate: "2026-11-29T17:18:00", NumberOfViewedImages: 125 }] },
};

describe("AgentLocator history import", () => {
  const h = toHistory(raw, lookup)!;

  it("maps the contact", () => {
    expect(h.contact).toMatchObject({ externalId: "13185176", name: "Jamie Test", email: "jamie@example.com", leadType: "Rental", pipeline: "New Lead", city: "Barrie", tags: ["S: Renting"] });
    expect(h.contact.registeredAt).toBe("2026-09-15T16:24:00.000Z");
    expect(h.contact.extraFields["AgentLocator status"]).toBe("Open");
  });

  it("keeps every timeline entry with its time, kind and status", () => {
    expect(h.activities.map((a) => a.kind)).toEqual(["Note", "Text", "Email", "Property view", "Stage change", "System"]);
    expect(h.activities[0]).toMatchObject({ note: "Wants 3 bed", pinned: true, date: "2026-09-16" });
    expect(h.activities[1].meta).toMatchObject({ direction: "out", status: "Failed" });
    expect(h.activities[2].note).toBe("Ready to move?\n\nHello there");
    expect(h.activities[3].note).toContain("62 Summerset Drive");
    expect(h.activities[3].note).toContain("3 times");
    expect(h.activities[5].note).toContain("Opened app");
    expect(new Set(h.activities.map((a) => a.externalId)).size).toBe(6);
  });

  it("records viewed homes", () => {
    expect(h.propertyViews[0]).toMatchObject({ mls: "S14218774", views: 3, price: 3150, photosViewed: 125 });
  });

  it("helpers", () => {
    expect(htmlToText("<style>x</style><p>A&amp;B</p>")).toBe("A&B");
    expect(torontoDay("2026-09-16T03:00:00Z")).toBe("2026-09-15");
  });
});

describe("AgentLocator history import: real-world shapes", () => {
  it("reads saved searches given as { items } and survives odd fields", () => {
    const h = toHistory(
      { guid: "1", profile: { leadInfo: { leadId: "1", fullName: "A B" }, leadSavedSearches: { items: [{ name: "Barrie, House", campaignStatus: "InProgress", numberOfSentEmails: 33 }] }, leadCustomFields: null, leadTags: null }, timeline: undefined },
      {},
    )!;
    expect(h.contact.extraFields["Saved searches"]).toBe("Barrie, House (active, 33 emails sent)");
    expect(h.activities).toEqual([]);
  });
});
