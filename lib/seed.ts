import "server-only";
import { getStore } from "@/lib/db";
import { newId, nowIso } from "@/lib/db/store";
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
  for (const c of sampleContacts) await store.remove("contacts", c.id);
  for (const l of await store.list("listings", { source: "sample" })) await store.remove("listings", l.id);
}
