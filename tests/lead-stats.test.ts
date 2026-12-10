import { describe, expect, it } from "vitest";
import { ago, freshness, initials, leadStats } from "@/lib/lead-stats";
import type { Activity, Conversation, Message, Task } from "@/lib/types";

const now = new Date("2026-12-10T18:00:00Z");

describe("ago", () => {
  it("shortens times", () => {
    expect(ago("2026-12-10T17:55:00Z", now)).toBe("5 M");
    expect(ago("2026-12-10T16:00:00Z", now)).toBe("2 H");
    expect(ago("2026-12-07T18:00:00Z", now)).toBe("3 D");
    expect(ago("2026-11-10T18:00:00Z", now)).toBe("4 wk");
    expect(ago("2026-06-10T18:00:00Z", now)).toBe("6 mth");
    expect(ago("2024-12-01T18:00:00Z", now)).toBe("2 yr");
    expect(ago(undefined, now)).toBe("");
  });
  it("bands freshness", () => {
    expect(freshness("2026-12-08T00:00:00Z", now)).toBe("fresh");
    expect(freshness("2026-11-20T00:00:00Z", now)).toBe("cooling");
    expect(freshness("2026-01-01T00:00:00Z", now)).toBe("cold");
    expect(freshness(undefined, now)).toBe("never");
  });
});

describe("initials", () => {
  it("uses first and last names", () => {
    expect(initials("Jamie Dunne")).toBe("JD");
    expect(initials("Kenecia")).toBe("K");
    expect(initials("Mary Anne de Silva")).toBe("MS");
    expect(initials("")).toBe("?");
  });
});

describe("leadStats", () => {
  it("counts calls, emails, texts and tasks per contact", () => {
    const acts: Activity[] = [
      { id: "1", contactId: "a", kind: "Call", note: "", date: "2026-12-01", createdAt: "2026-12-01T15:00:00Z" },
      { id: "2", contactId: "a", kind: "Note", note: "", date: "2026-12-09", createdAt: "2026-12-09T15:00:00Z" },
      { id: "3", contactId: "a", kind: "Email", note: "", date: "2026-12-05", createdAt: "2026-12-09T15:00:00Z" },
    ];
    const convs = [{ id: "c1", contactId: "a" }] as Conversation[];
    const msgs = [
      { id: "m1", conversationId: "c1", direction: "out", channel: "sms", status: "sent", createdAt: "2026-12-08T15:00:00Z" },
      { id: "m2", conversationId: "c1", direction: "out", channel: "sms", status: "blocked", createdAt: "2026-12-09T15:00:00Z" },
      { id: "m3", conversationId: "c1", direction: "in", channel: "sms", status: "received", createdAt: "2026-12-09T16:00:00Z" },
    ] as Message[];
    const tasks = [
      { id: "t1", contactId: "a", done: false, due: "2026-12-01" },
      { id: "t2", contactId: "a", done: true },
    ] as Task[];
    const s = leadStats(acts, convs, msgs, tasks, "2026-12-10").get("a")!;
    expect(s.calls.count).toBe(1);
    expect(s.emails).toEqual({ count: 1, last: "2026-12-05T12:00:00.000Z" });
    expect(s.texts.count).toBe(1);
    expect(s.lastContact).toBe("2026-12-08T15:00:00Z");
    expect(s.lastActive).toBe("2026-12-09T16:00:00Z");
    expect([s.openTasks, s.overdueTasks, s.doneTasks]).toEqual([1, 1, 1]);
  });
});
