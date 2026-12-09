import "server-only";
import { FileStore } from "./file-store";
import { SupabaseStore } from "./supabase-store";
import type { Store } from "./store";

let store: Store | null = null;

/** Supabase when its keys are set; otherwise a local file (development only). */
export function getStore(): Store {
  if (store) return store;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && key) {
    store = new SupabaseStore(url, key, process.env.CRM_OWNER_ID);
  } else {
    if (process.env.NODE_ENV === "production" && !process.env.ALLOW_FILE_STORE) {
      throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in production.");
    }
    store = new FileStore();
  }
  return store;
}

/** For tests: swap in a store. */
export function setStore(s: Store | null) {
  store = s;
}
