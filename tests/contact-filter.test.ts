import { describe, expect, it } from "vitest";
import { applyFilter, contactsCsv, filterFromParams, filterToQuery, taskCounts } from "@/lib/contact-filter";
import type { Contact, Task } from "@/lib/types";

const c = (id: string, extra: Partial<Contact> = {}): Contact => ({ id, name: id, stage: "New lead", source: "Web", score: "unknown", qualification: {}, createdAt: `2026-01-0${id.length}T00:00:00Z`, ...extra });

describe("contact filters", () => {
  const people = [
    c("a", { tags: ["AgentLocator", "Investor"], priority: 1, score: "hot" }),
    c("bb", { tags: ["BoldTrail"], stage: "Past client" }),
    c("ccc", { tags: ["AgentLocator"], priority: 2, city: "Barrie" }),
  ];
  const tasks: Task[] = [{ id: "t", contactId: "ccc", title: "x", kind: "Call", due: "2026-01-01", done: false, createdAt: "" }];
  const counts = taskCounts(tasks, "2026-02-01");

  it("filters by tag, priority, stage, tasks and search", () => {
    expect(applyFilter(people, { tag: "AgentLocator" }, counts).map((x) => x.id)).toEqual(["ccc", "a"]);
    expect(applyFilter(people, { priority: "any", sort: "priority" }, counts).map((x) => x.id)).toEqual(["a", "ccc"]);
    expect(applyFilter(people, { stage: "Past client" }, counts).map((x) => x.id)).toEqual(["bb"]);
    expect(applyFilter(people, { tasks: "overdue" }, counts).map((x) => x.id)).toEqual(["ccc"]);
    expect(applyFilter(people, { q: "barrie" }, counts).map((x) => x.id)).toEqual(["ccc"]);
  });

  it("round-trips through the query string", () => {
    const f = filterFromParams(new URLSearchParams("tag=BoldTrail&sort=name&bogus=1"));
    expect(f).toEqual({ tag: "BoldTrail", sort: "name" });
    expect(filterToQuery(f)).toBe("tag=BoldTrail&sort=name");
  });

  it("exports CSV with tags and escaping", () => {
    const csv = contactsCsv([c("a", { name: 'Ann "Q", Jr', tags: ["X", "Y"] })]);
    expect(csv).toContain('"Ann ""Q"", Jr"');
    expect(csv).toContain("X; Y");
  });
});
