import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/types";
import type { CollectionName, Collections, ListOptions, Store } from "./store";

/** Every contact column except the heavy homes-viewed list (shown only on a contact's own page). */
const LIGHT_CONTACT_COLUMNS = [
  "id", "owner_id", "name", "email", "phone", "address", "postal", "lat", "lng", "geo_quality", "stage", "source", "source_page", "score",
  "qualification", "match_radius_mi", "consent_email", "consent_sms", "consent_source", "consent_date", "unsubscribed_at", "notes", "company",
  "birthday", "address_type", "value_history", "purchase_price", "purchase_date", "mortgage_balance", "mortgage_renewal", "last_value_update_sent",
  "campaign_id", "campaign_start", "created_at", "last_contacted_at", "sample", "tags", "priority", "lead_type", "city", "price_min", "price_max",
  "timeline", "additional_contacts", "wedding_anniversary", "buyer_info", "seller_info", "custom_fields", "external_id", "home_alerts", "ref_source",
  "owns_or_rents", "house_to_sell", "home_phone", "work_phone", "last_active_at", "mortgage",
].join(",");

const snake = (s: string) => s.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
const camel = (s: string) => s.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

function toRow(obj: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  // A key that's present but undefined means "clear this field".
  for (const [k, v] of Object.entries(obj)) out[snake(k)] = v === undefined ? null : v;
  return out;
}
function fromRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  // `location` is a generated PostGIS column; the app works with lat/lng.
  for (const [k, v] of Object.entries(row)) if (v !== null && k !== "location" && k !== "owner_id") out[camel(k)] = v;
  return out as T;
}

/**
 * Explains a wrong database key without ever printing it: reads only the key's
 * kind, and for legacy keys the role and project they were issued for.
 */
export function describeKeyProblem(url: string, key: string): string | null {
  const ref = url.match(/^https:\/\/([a-z0-9]+)\.supabase\.co$/)?.[1];
  if (!ref) return "SUPABASE_URL should look like https://<project>.supabase.co";
  if (key.startsWith("sb_publishable_")) return "SUPABASE_SERVICE_ROLE_KEY is the publishable key; use the service_role (or sb_secret_) key";
  if (key.startsWith("sb_secret_")) return null;
  const parts = key.split(".");
  if (parts.length !== 3) return `SUPABASE_SERVICE_ROLE_KEY is not a Supabase key (expected 3 parts, found ${parts.length})`;
  try {
    const claims = JSON.parse(Buffer.from(parts[1], "base64url").toString()) as { role?: string; ref?: string };
    if (claims.role !== "service_role") return `SUPABASE_SERVICE_ROLE_KEY has role "${claims.role}"; copy the service_role key instead`;
    if (claims.ref && claims.ref !== ref) return `SUPABASE_SERVICE_ROLE_KEY belongs to project ${claims.ref}, but SUPABASE_URL is project ${ref}`;
  } catch {
    return "SUPABASE_SERVICE_ROLE_KEY could not be read; it may be cut off";
  }
  return null;
}

/** Production storage. Uses the service-role key, so it must only ever run on the server. */
export class SupabaseStore implements Store {
  private db: SupabaseClient;

  constructor(url: string, serviceKey: string, private ownerId?: string) {
    url = url.trim().replace(/\/+$/, "");
    serviceKey = serviceKey.trim().replace(/^["']|["']$/g, "");
    const problem = describeKeyProblem(url, serviceKey);
    if (problem) console.error(`[supabase] ${problem}`);
    this.db = createClient(url, serviceKey, { auth: { persistSession: false } });
  }

  /**
   * Reads every matching row. Supabase returns at most 1,000 rows per request, so after the first page
   * the rest are fetched several at a time instead of one after another.
   */
  async list<K extends CollectionName>(col: K, where?: Partial<Collections[K]>, opts?: ListOptions<K>) {
    const PAGE = 1000;
    const cols = opts?.columns?.length
      ? opts.columns.map((c) => snake(c)).join(",")
      : col === "contacts" && !opts?.full
        ? LIGHT_CONTACT_COLUMNS
        : "*";
    const page = (from: number, count = false) => {
      let q = this.db.from(col).select(cols, count ? { count: "exact" } : undefined);
      for (const [k, v] of Object.entries(where ?? {})) if (v !== undefined) q = q.eq(snake(k), v as never);
      return q.order("id").range(from, from + PAGE - 1);
    };
    const first = await page(0, true);
    if (first.error) throw new Error(`${col}: ${first.error.message}`);
    const rows: Record<string, unknown>[] = [...((first.data ?? []) as unknown as Record<string, unknown>[])];
    const total = first.count ?? rows.length;
    const starts: number[] = [];
    for (let from = PAGE; from < total; from += PAGE) starts.push(from);
    for (let i = 0; i < starts.length; i += 6) {
      const res = await Promise.all(starts.slice(i, i + 6).map((f) => page(f)));
      for (const r of res) {
        if (r.error) throw new Error(`${col}: ${r.error.message}`);
        rows.push(...((r.data ?? []) as unknown as Record<string, unknown>[]));
      }
    }
    return rows.map((r) => fromRow<Collections[K]>(r));
  }

  async get<K extends CollectionName>(col: K, id: string) {
    const { data, error } = await this.db.from(col).select("*").eq("id", id).maybeSingle();
    if (error) throw new Error(`${col}: ${error.message}`);
    return data ? fromRow<Collections[K]>(data) : null;
  }

  async insert<K extends CollectionName>(col: K, row: Collections[K]) {
    const payload = { ...toRow(row), ...(this.ownerId ? { owner_id: this.ownerId } : {}) };
    const { data, error } = await this.db.from(col).insert(payload).select("*").single();
    if (error) throw new Error(`${col}: ${error.message}`);
    return fromRow<Collections[K]>(data);
  }

  async insertMany<K extends CollectionName>(col: K, rows: Collections[K][]) {
    for (let i = 0; i < rows.length; i += 500) {
      const chunk = rows.slice(i, i + 500).map((r) => ({ ...toRow(r), ...(this.ownerId ? { owner_id: this.ownerId } : {}) }));
      const { error } = await this.db.from(col).insert(chunk);
      if (error) throw new Error(`${col}: ${error.message}`);
    }
    return rows.length;
  }

  async update<K extends CollectionName>(col: K, id: string, patch: Partial<Collections[K]>) {
    const { data, error } = await this.db.from(col).update(toRow(patch)).eq("id", id).select("*").single();
    if (error) throw new Error(`${col}: ${error.message}`);
    return fromRow<Collections[K]>(data);
  }

  async remove<K extends CollectionName>(col: K, id: string) {
    const { error } = await this.db.from(col).delete().eq("id", id);
    if (error) throw new Error(`${col}: ${error.message}`);
  }

  async getSettings(): Promise<Settings> {
    const { data, error } = await this.db.from("settings").select("data").eq("id", 1).maybeSingle();
    if (error) throw new Error(`settings: ${error.message}`);
    return { ...DEFAULT_SETTINGS, ...((data?.data as Partial<Settings>) ?? {}) };
  }

  async saveSettings(patch: Partial<Settings>) {
    const next = { ...(await this.getSettings()), ...patch };
    const { error } = await this.db.from("settings").upsert({ id: 1, data: next });
    if (error) throw new Error(`settings: ${error.message}`);
    return next;
  }

  private bucket() {
    return this.db.storage.from("contact-files");
  }

  async putFile(path: string, bytes: Uint8Array, mime: string) {
    let { error } = await this.bucket().upload(path, bytes, { contentType: mime, upsert: false });
    if (error && /not found/i.test(error.message)) {
      // First upload: create the private bucket.
      await this.db.storage.createBucket("contact-files", { public: false, fileSizeLimit: 25 * 1024 * 1024 });
      ({ error } = await this.bucket().upload(path, bytes, { contentType: mime, upsert: false }));
    }
    if (error) throw new Error(`file upload: ${error.message}`);
  }

  async getFile(path: string, downloadName: string) {
    const { data, error } = await this.bucket().createSignedUrl(path, 60, { download: downloadName });
    if (error || !data) throw new Error(`file link: ${error?.message}`);
    return { redirect: data.signedUrl };
  }

  async deleteFile(path: string) {
    const { error } = await this.bucket().remove([path]);
    if (error) throw new Error(`file delete: ${error.message}`);
  }

  /** Radius search done inside Postgres with PostGIS (see supabase/migrations). */
  async contactsWithin(lat: number, lng: number, miles: number) {
    const { data, error } = await this.db.rpc("contacts_within", { p_lat: lat, p_lng: lng, p_miles: miles });
    if (error) throw new Error(`contacts_within: ${error.message}`);
    return (data ?? []) as { id: string; distance_mi: number }[];
  }
}
