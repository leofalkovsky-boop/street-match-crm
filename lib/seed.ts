import "server-only";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
import { todayToronto, addDays } from "@/lib/dates";
import type { Contact, Listing } from "@/lib/types";

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

/** Made-up people and listings around Barrie for trying the CRM. All marked as samples. */
const CONTACTS: [string, string, string, number, number, Contact["stage"]][] = [
  ["Sarah Chen", "12 Sample Cres, Barrie", "L4N", 44.3521, -79.6702, "Past client"],
  ["Daniel Okafor", "48 Sample Dr, Barrie", "L4N", 44.3468, -79.6588, "Sphere"],
  ["Maria Rossi", "7 Sample St, Barrie", "L4M", 44.4005, -79.6741, "Past client"],
  ["James Whitfield", "220 Sample Rd, Barrie", "L4M", 44.4103, -79.6512, "Sphere"],
  ["Priya Nair", "15 Sample Lane, Innisfil", "L9S", 44.3094, -79.5621, "Active buyer"],
  ["Tom Kowalski", "3 Sample Ct, Midhurst", "L9X", 44.4446, -79.7318, "Past client"],
  ["Hannah Lee", "90 Sample Ave, Barrie", "L4N", 44.3605, -79.6904, "Sphere"],
  ["Omar Haddad", "61 Sample Blvd, Barrie", "L4M", 44.3907, -79.6823, "Active seller"],
];

const LISTINGS: [string, string, string, number, number, number, number, number, number][] = [
  ["101 Sample Way", "Barrie", "L4N", 44.3497, -79.6655, 899_000, 4, 3, 0],
  ["24 Sample Gate", "Barrie", "L4M", 44.4051, -79.6633, 749_900, 3, 2, 1],
  ["8 Sample Shore Rd", "Innisfil", "L9S", 44.3142, -79.5555, 1_150_000, 4, 3, 2],
];

export async function loadSampleData() {
  const store = getStore();
  if ((await store.list("contacts")).some((c) => c.sample)) return;
  for (const [name, address, postal, lat, lng, stage] of CONTACTS) {
    await store.insert("contacts", {
      id: newId(),
      name,
      address,
      postal,
      lat,
      lng,
      geoQuality: "exact",
      stage,
      source: "Sample",
      score: "unknown",
      qualification: {},
      consentEmail: "implied",
      consentSms: "none",
      email: `${name.split(" ")[0].toLowerCase()}@example.com`,
      phone: undefined,
      createdAt: nowIso(),
      sample: true,
    });
  }
  const byName = new Map((await store.list("contacts")).filter((c) => c.sample).map((c) => [c.name, c.id]));
  const t = todayToronto();
  const deal = (name: string, side: "Buyer" | "Seller", stage: string, address: string, price: number, close?: string, mortgage = "Not discussed") =>
    store.insert("deals", {
      id: newId(), contactId: byName.get(name)!, side, stage: stage as never, address, price, commissionPct: 2.5, closeDate: close,
      docs: {}, mortgage: mortgage as never, createdAt: nowIso(),
    });
  await deal("Priya Nair", "Buyer", "Active", "Looking: Innisfil, 3 bed", 750_000, undefined, "Pre-approval");
  await deal("Omar Haddad", "Seller", "Appointment", "61 Sample Blvd, Barrie", 820_000);
  await deal("Sarah Chen", "Seller", "Conditional", "12 Sample Cres, Barrie", 915_000, addDays(t, 12));
  const task = (name: string, title: string, kind: string, due: string, time?: string) =>
    store.insert("tasks", { id: newId(), contactId: byName.get(name), title, kind: kind as never, due, time, done: false, createdAt: nowIso() });
  await task("Priya Nair", "Send Innisfil listings under $775K", "Email", t);
  await task("Omar Haddad", "Listing appointment: bring CMA", "Meeting", t, "16:30");
  await task("Sarah Chen", "Confirm financing condition waived", "Call", addDays(t, -1));
  await task("Tom Kowalski", "Home anniversary check-in", "Call", addDays(t, 3));
  const val = (name: string, values: [string, number][], purchasePrice: number, purchaseDate: string, mortgageBalance?: number, mortgageRenewal?: string) =>
    store.update("contacts", byName.get(name)!, { valueHistory: values.map(([date, value]) => ({ date, value })), purchasePrice, purchaseDate, mortgageBalance, mortgageRenewal });
  await val("Maria Rossi", [["2025-12-01", 812_000], ["2026-06-01", 838_000], ["2026-11-15", 851_000]], 540_000, "2017-05-20", 310_000, addDays(t, 95));
  await val("Tom Kowalski", [["2026-03-01", 975_000], ["2026-10-01", 1_010_000]], 690_000, "2019-08-01", 455_000);
  await store.insert("activities", { id: newId(), contactId: byName.get("Sarah Chen")!, kind: "Call", note: "Buyer's lender needs 2 more days for appraisal. Sarah is fine with extending.", date: addDays(t, -2), createdAt: nowIso() });

  for (const [address, city, postal, lat, lng, price, beds, baths, ago] of LISTINGS) {
    const l: Listing = { id: newId(), address, city, postal, lat, lng, price, beds, baths, status: "active", listedAt: daysAgo(ago), source: "sample" };
    await store.insert("listings", l);
  }
}

export async function removeSampleData() {
  const store = getStore();
  const sampleContacts = (await store.list("contacts")).filter((c) => c.sample);
  const ids = new Set(sampleContacts.map((c) => c.id));
  for (const conv of await store.list("conversations")) {
    if (!ids.has(conv.contactId)) continue;
    for (const m of await store.list("messages", { conversationId: conv.id })) await store.remove("messages", m.id);
    await store.remove("conversations", conv.id);
  }
  for (const m of await store.list("street_matches")) if (ids.has(m.contactId)) await store.remove("street_matches", m.id);
  for (const x of await store.list("tasks")) if (x.contactId && ids.has(x.contactId)) await store.remove("tasks", x.id);
  for (const x of await store.list("deals")) if (ids.has(x.contactId)) await store.remove("deals", x.id);
  for (const x of await store.list("activities")) if (ids.has(x.contactId)) await store.remove("activities", x.id);
  for (const c of sampleContacts) await store.remove("contacts", c.id);
  for (const l of await store.list("listings", { source: "sample" })) await store.remove("listings", l.id);
}
