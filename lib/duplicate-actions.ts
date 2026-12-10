"use server";

import { revalidatePath } from "next/cache";
import { getStore } from "@/lib/db";
import { findDuplicates, mergedFields, primaryFirst } from "@/lib/duplicates";
import type { Contact } from "@/lib/types";

const LINKED = ["tasks", "activities", "deals", "conversations", "street_matches", "contact_files"] as const;
type Linked = Map<string, { col: (typeof LINKED)[number]; id: string }[]>;

/** Everything linked to a contact, loaded once so a big merge doesn't query per contact. */
async function linkedIndex(): Promise<Linked> {
  const store = getStore();
  const idx: Linked = new Map();
  for (const col of LINKED) {
    for (const row of (await store.list(col)) as { id: string; contactId?: string }[]) {
      if (row.contactId) idx.set(row.contactId, [...(idx.get(row.contactId) ?? []), { col, id: row.id }]);
    }
  }
  return idx;
}

/** Moves everything linked to the duplicates onto the kept contact, then deletes the duplicates. */
async function merge(keep: Contact, drop: Contact[], idx: Linked) {
  const store = getStore();
  if (!drop.length) return;
  await store.update("contacts", keep.id, mergedFields(keep, drop));
  for (const d of drop) {
    for (const { col, id } of idx.get(d.id) ?? []) await store.update(col, id, { contactId: keep.id } as never);
    await store.remove("contacts", d.id);
  }
}

export async function mergeGroup(form: FormData) {
  const store = getStore();
  const ids = form.getAll("ids").map(String).slice(0, 20);
  const keepId = String(form.get("keep") ?? ids[0]);
  const all = (await Promise.all(ids.map((id) => store.get("contacts", id)))).filter((c) => c != null);
  const keep = all.find((c) => c.id === keepId);
  if (!keep) return;
  await merge(keep, all.filter((c) => c.id !== keepId), await linkedIndex());
  revalidatePath("/", "layout");
}

/** Merges every "safe" group: same email or phone, or same name where only one record has contact details. */
export async function mergeAllSafe(): Promise<void> {
  const store = getStore();
  const groups = findDuplicates(await store.list("contacts")).filter((g) => g.safe);
  const idx = await linkedIndex();
  const done = new Set<string>();
  for (const g of groups) {
    const live = g.contacts.filter((c) => !done.has(c.id));
    if (live.length < 2) continue;
    const [keep, ...rest] = primaryFirst(live);
    rest.forEach((c) => done.add(c.id));
    done.add(keep.id);
    await merge(keep, rest, idx);
  }
  revalidatePath("/", "layout");
}
