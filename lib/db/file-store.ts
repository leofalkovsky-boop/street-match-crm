import { promises as fs } from "node:fs";
import path from "node:path";
import { DEFAULT_SETTINGS, type Settings } from "@/lib/types";
import { matches, type CollectionName, type Collections, type ListOptions, type Store } from "./store";

type Data = { [K in CollectionName]: Collections[K][] } & { settings: Settings };

const empty = (): Data => ({
  contacts: [],
  listings: [],
  street_matches: [],
  conversations: [],
  messages: [],
  tasks: [],
  deals: [],
  activities: [],
  campaigns: [],
  email_designs: [],
  contact_files: [],
  saved_filters: [],
  settings: { ...DEFAULT_SETTINGS },
});

/**
 * Local JSON-file storage for development and tests. Never used in production:
 * real contact data belongs in Supabase. The file lives in `.data/`, which is git-ignored.
 */
export class FileStore implements Store {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private file = path.join(process.cwd(), ".data", "dev-db.json")) {}

  /** Always reads the file, because Next.js may load this module more than once. */
  private async load(): Promise<Data> {
    try {
      return { ...empty(), ...JSON.parse(await fs.readFile(this.file, "utf8")) } as Data;
    } catch {
      return empty();
    }
  }

  private async persist(d: Data) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(d, null, 2));
    await fs.rename(tmp, this.file);
  }

  /** Serialise writes so concurrent requests can't overwrite each other. */
  private write<T>(fn: (d: Data) => T): Promise<T> {
    const run = this.queue.then(async () => {
      const d = await this.load();
      const out = fn(d);
      await this.persist(d);
      return out;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  async list<K extends CollectionName>(col: K, where?: Partial<Collections[K]>, _opts?: ListOptions<K>) {
    const d = await this.load();
    return (d[col] as Collections[K][]).filter((r) => matches(r, where));
  }

  async get<K extends CollectionName>(col: K, id: string) {
    const d = await this.load();
    return ((d[col] as Collections[K][]).find((r) => (r as { id: string }).id === id) ?? null);
  }

  insert<K extends CollectionName>(col: K, row: Collections[K]) {
    return this.write((d) => {
      (d[col] as Collections[K][]).push(row);
      return row;
    });
  }

  insertMany<K extends CollectionName>(col: K, rows: Collections[K][]) {
    return this.write((d) => {
      (d[col] as Collections[K][]).push(...rows);
      return rows.length;
    });
  }

  update<K extends CollectionName>(col: K, id: string, patch: Partial<Collections[K]>) {
    return this.write((d) => {
      const rows = d[col] as Collections[K][];
      const i = rows.findIndex((r) => (r as { id: string }).id === id);
      if (i < 0) throw new Error(`${col} ${id} not found`);
      rows[i] = { ...rows[i], ...patch };
      return rows[i];
    });
  }

  remove<K extends CollectionName>(col: K, id: string) {
    return this.write((d) => {
      (d as unknown as Record<string, unknown[]>)[col] = (d[col] as Collections[K][]).filter((r) => (r as { id: string }).id !== id);
    });
  }

  async getSettings() {
    return (await this.load()).settings;
  }

  saveSettings(patch: Partial<Settings>) {
    return this.write((d) => (d.settings = { ...d.settings, ...patch }));
  }

  private filePath(p: string) {
    const safe = p.replace(/\.\.+/g, "").replace(/^\/+/, "");
    return path.join(path.dirname(this.file), "files", safe);
  }

  async putFile(p: string, bytes: Uint8Array) {
    const f = this.filePath(p);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(f, bytes);
  }

  async getFile(p: string) {
    return { bytes: new Uint8Array(await fs.readFile(this.filePath(p))) };
  }

  async deleteFile(p: string) {
    await fs.rm(this.filePath(p), { force: true });
  }
}
