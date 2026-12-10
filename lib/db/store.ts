import type { Activity, Campaign, Contact, EmailDesign, Conversation, Deal, Listing, Message, Settings, StreetMatch, Task } from "@/lib/types";

export interface Collections {
  contacts: Contact;
  listings: Listing;
  street_matches: StreetMatch;
  conversations: Conversation;
  messages: Message;
  tasks: Task;
  deals: Deal;
  activities: Activity;
  campaigns: Campaign;
  email_designs: EmailDesign;
}
export type CollectionName = keyof Collections;

/** Storage used by the whole app. Two implementations: a local JSON file (dev/tests) and Supabase (production). */
export interface Store {
  list<K extends CollectionName>(col: K, where?: Partial<Collections[K]>): Promise<Collections[K][]>;
  get<K extends CollectionName>(col: K, id: string): Promise<Collections[K] | null>;
  insert<K extends CollectionName>(col: K, row: Collections[K]): Promise<Collections[K]>;
  insertMany<K extends CollectionName>(col: K, rows: Collections[K][]): Promise<number>;
  update<K extends CollectionName>(col: K, id: string, patch: Partial<Collections[K]>): Promise<Collections[K]>;
  remove<K extends CollectionName>(col: K, id: string): Promise<void>;
  getSettings(): Promise<Settings>;
  saveSettings(patch: Partial<Settings>): Promise<Settings>;
}

export const newId = () =>
  (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);

export const nowIso = () => new Date().toISOString();

export function matches<T>(row: T, where?: Partial<T>): boolean {
  if (!where) return true;
  return Object.entries(where).every(([k, v]) => v === undefined || (row as Record<string, unknown>)[k] === v);
}
