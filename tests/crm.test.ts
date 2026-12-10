import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw Object.assign(new Error("REDIRECT"), { url }); } }));

import { FileStore } from "@/lib/db/file-store";
import { getStore, setStore } from "@/lib/db";
import { deleteContact, logActivity, moveDeal, saveContact, saveDeal, saveTask, toggleTask } from "@/lib/actions";
import { loadSampleData, removeSampleData } from "@/lib/seed";
import { addDays, todayToronto } from "@/lib/dates";

const dir = mkdtempSync(path.join(tmpdir(), "crm-crm-"));
let n = 0;
beforeEach(() => setStore(new FileStore(path.join(dir, `db-${n++}.json`))));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const fd = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
const redirectOf = async (p: Promise<unknown>) => { try { await p; } catch (e) { return (e as { url?: string }).url; } return undefined; };

describe("contacts, activity and tasks", () => {
  it("adds a contact by hand with no automatic messaging", async () => {
    const url = await redirectOf(saveContact(fd({ name: "Grace Lee", phone: "705-555-0111", address: "4 Sample Ct, Barrie", postal: "l4n 1a1", stage: "Past client" })));
    const [c] = await getStore().list("contacts");
    expect(url).toBe(`/contacts/${c.id}`);
    expect(c).toMatchObject({ name: "Grace Lee", postal: "L4N 1A1", consentSms: "none", consentEmail: "none", geoQuality: "approximate" });
    expect(c.lat).toBeTypeOf("number");
  });

  it("logging a call updates last contact and can schedule a follow-up task", async () => {
    await redirectOf(saveContact(fd({ name: "Ben" })));
    const [c] = await getStore().list("contacts");
    const due = addDays(todayToronto(), 3);
    await logActivity(fd({ contactId: c.id, kind: "Call", note: "Left voicemail", followUp: due }));
    expect((await getStore().get("contacts", c.id))!.lastContactedAt).toBeTruthy();
    const [t] = await getStore().list("tasks");
    expect(t).toMatchObject({ contactId: c.id, due, kind: "Follow-up", title: "Follow up with Ben", done: false });
    await toggleTask(fd({ id: t.id }));
    expect((await getStore().get("tasks", t.id))!).toMatchObject({ done: true, doneAt: todayToronto() });
    await toggleTask(fd({ id: t.id }));
    expect((await getStore().get("tasks", t.id))!.done).toBe(false);
  });

  it("saves standalone tasks and ignores empty ones", async () => {
    await saveTask(fd({ title: "  ", kind: "Call" }));
    await saveTask(fd({ title: "Order sign", kind: "Other", due: "2026-12-12", time: "09:30" }));
    const all = await getStore().list("tasks");
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ title: "Order sign", kind: "Other", due: "2026-12-12", time: "09:30" });
  });

  it("deleting a contact removes their tasks, deals and notes", async () => {
    await redirectOf(saveContact(fd({ name: "Temp" })));
    const [c] = await getStore().list("contacts");
    await logActivity(fd({ contactId: c.id, kind: "Note", note: "x" }));
    await saveTask(fd({ title: "t", contactId: c.id }));
    await redirectOf(saveDeal(fd({ contactId: c.id, side: "Buyer", stage: "Lead", commissionPct: "2.5" })));
    expect(await redirectOf(deleteContact(fd({ id: c.id })))).toBe("/contacts");
    for (const col of ["contacts", "tasks", "deals", "activities"] as const) expect(await getStore().list(col)).toHaveLength(0);
  });
});

describe("deals", () => {
  it("creates a deal, records document status and moves the client along", async () => {
    await redirectOf(saveContact(fd({ name: "Ana", stage: "New lead" })));
    const [c] = await getStore().list("contacts");
    const url = await redirectOf(saveDeal(fd({
      contactId: c.id, side: "Seller", stage: "Active", price: "$899,000", commissionPct: "2.5", address: "9 Sample Rd",
      "doc:Listing Agreement": "Signed", "doc:FINTRAC identification record": "Sent for signature", mortgage: "Not discussed",
    })));
    const [d] = await getStore().list("deals");
    expect(url).toBe(`/pipeline/${d.id}`);
    expect(d).toMatchObject({ price: 899000, commissionPct: 2.5, stage: "Active" });
    expect(d.docs["Listing Agreement"]).toBe("Signed");
    expect(d.docs["Agreement of Purchase and Sale"]).toBe("Not started");
    expect((await getStore().get("contacts", c.id))!.stage).toBe("Active seller");

    await moveDeal(d.id, "Closed");
    expect((await getStore().get("deals", d.id))!.closedAt).toBeTruthy();
    expect((await getStore().get("contacts", c.id))!.stage).toBe("Past client");
  });

  it("rejects unknown stages and clamps commission", async () => {
    await redirectOf(saveContact(fd({ name: "Zed" })));
    const [c] = await getStore().list("contacts");
    await redirectOf(saveDeal(fd({ contactId: c.id, side: "Buyer", stage: "Bogus", commissionPct: "55" })));
    const [d] = await getStore().list("deals");
    expect(d.stage).toBe("Lead");
    expect(d.commissionPct).toBe(10);
    await moveDeal(d.id, "Nope" as never);
    expect((await getStore().get("deals", d.id))!.stage).toBe("Lead");
  });
});

describe("sample data", () => {
  it("loads deals and tasks with the sample contacts and removes them all", async () => {
    await loadSampleData();
    expect((await getStore().list("deals")).length).toBe(3);
    expect((await getStore().list("tasks")).length).toBe(4);
    await removeSampleData();
    for (const col of ["contacts", "listings", "tasks", "deals", "activities"] as const) expect(await getStore().list(col)).toHaveLength(0);
  });
});
