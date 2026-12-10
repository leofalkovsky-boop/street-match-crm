import { describe, expect, it } from "vitest";
import { findDuplicates, mergedFields, nameKey } from "@/lib/duplicates";
import type { Contact } from "@/lib/types";

const c = (id: string, x: Partial<Contact>): Contact => ({ id, name: "", stage: "Sphere", source: "x", score: "unknown", qualification: {}, createdAt: `2026-0${id}-01T00:00:00Z`, ...x });

describe("duplicates", () => {
  it("normalizes names", () => expect(nameKey("Dr. José  Smith-Lee")).toBe("josesmithlee"));

  it("finds same-name pairs and marks them safe only without conflicting details", () => {
    const g = findDuplicates([
      c("1", { name: "Anna Petrova", email: "anna@example.com", tags: ["BoldTrail"], source: "BoldTrail" }),
      c("2", { name: "anna petrova", tags: ["LinkedIn"], source: "LinkedIn", customFields: { LinkedIn: "https://linkedin.com/in/a" } }),
      c("5", { name: "Sam Johnson", source: "LinkedIn" }),
      c("6", { name: "Sam Johnson", source: "LinkedIn" }),
      c("3", { name: "John Smithers", email: "j1@example.com" }),
      c("4", { name: "John Smithers", email: "j2@example.com" }),
    ]);
    const anna = g.find((x) => x.contacts.some((k) => k.id === "1"))!;
    const john = g.find((x) => x.contacts.some((k) => k.id === "3"))!;
    expect(anna.safe).toBe(true);
    expect(anna.contacts[0].id).toBe("1");
    expect(john.safe).toBe(false);
    expect(g.find((x) => x.contacts.some((k) => k.id === "5"))!.safe).toBe(false);
  });

  it("merges tags, fields and consent", () => {
    const keep = c("1", { name: "A", email: "a@example.com", tags: ["BoldTrail"], consentEmail: "none" });
    const m = mergedFields(keep, [c("2", { name: "A", tags: ["LinkedIn"], customFields: { "Job title": "CEO" }, consentEmail: "implied", phone: "7055550100" })]);
    expect(m.tags).toEqual(["BoldTrail", "LinkedIn"]);
    expect(m.customFields).toEqual({ "Job title": "CEO" });
    expect(m.consentEmail).toBe("implied");
    expect(m.phone).toBe("7055550100");
    expect(m.createdAt).toBeUndefined(); // the kept record is already the oldest
  });
});
