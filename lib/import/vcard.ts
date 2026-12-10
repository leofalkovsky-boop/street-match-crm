/**
 * vCard (.vcf) and CSV parsing for contact import. Pure functions: runs in the browser
 * (so a large export never has to be uploaded whole) and in tests.
 */

export interface ImportedContact {
  name: string;
  email?: string;
  phone?: string;
  address?: string;
  postal?: string;
  addressType?: "home" | "other" | "work";
  company?: string;
  birthday?: string;
  notes?: string;
  /** Extra fields from CRM exports (AgentLocator, kvCORE, Follow Up Boss…) */
  source?: string;
  leadType?: string;
  pipeline?: string;
  tags?: string[];
  /** YYYY-MM-DD or ISO date the lead registered */
  registeredAt?: string;
  city?: string;
  /** Notes, call notes and tasks history, saved as one timeline note */
  history?: string;
  /** LinkedIn profile link */
  profileUrl?: string;
  /** Job title */
  title?: string;
  /** Id in the old CRM */
  externalId?: string;
  /** Other columns worth keeping, shown as custom fields */
  extraFields?: Record<string, string>;
}

export interface ImportSummary {
  total: number;
  usable: ImportedContact[];
  skipped: { noName: number; noContactInfo: number; businessOnly: number };
  withAddress: number;
  withHomeAddress: number;
}

/** vCard text escapes: \n \, \; \\ */
const unescape = (v: string) => v.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1").trim();

interface Prop {
  name: string;
  params: Record<string, string[]>;
  value: string;
  group?: string;
}

function parseLine(line: string): Prop | null {
  // NAME;PARAM=a,b;TYPE=HOME:value   (value may contain ':'; params may be quoted)
  let i = 0;
  let inQuote = false;
  for (; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuote = !inQuote;
    else if (c === ":" && !inQuote) break;
  }
  if (i >= line.length) return null;
  const head = line.slice(0, i);
  const value = line.slice(i + 1);
  const parts = head.split(";");
  let name = parts[0];
  let group: string | undefined;
  const dot = name.indexOf(".");
  if (dot > 0) {
    group = name.slice(0, dot);
    name = name.slice(dot + 1);
  }
  const params: Record<string, string[]> = {};
  for (const p of parts.slice(1)) {
    const eq = p.indexOf("=");
    const k = (eq > 0 ? p.slice(0, eq) : "TYPE").toUpperCase();
    const vals = (eq > 0 ? p.slice(eq + 1) : p).replace(/"/g, "").split(",").map((s) => s.trim().toLowerCase());
    params[k] = [...(params[k] ?? []), ...vals];
  }
  return { name: name.toUpperCase(), params, value, group };
}

function decodeQuotedPrintable(v: string) {
  const bytes: number[] = [];
  const s = v.replace(/=\r?\n/g, "");
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "=" && /^[0-9A-F]{2}$/i.test(s.slice(i + 1, i + 3))) {
      bytes.push(parseInt(s.slice(i + 1, i + 3), 16));
      i += 2;
    } else bytes.push(s.charCodeAt(i));
  }
  try {
    return new TextDecoder().decode(new Uint8Array(bytes));
  } catch {
    return s;
  }
}

const CA_POSTAL = /\b([ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z])\s?(\d[ABCEGHJ-NPRSTV-Z]\d)\b/i;

function cleanPhone(raw: string) {
  const v = raw.replace(/^tel:/i, "").trim();
  const digits = v.replace(/\D/g, "");
  return digits.length >= 7 ? v : "";
}

/** Split a .vcf file into contacts. Photos and other large fields are ignored. */
export function parseVcf(text: string): ImportedContact[] {
  // Unfold continuation lines (RFC 6350 §3.2). Quoted-printable soft breaks ("=" at line end) are joined
  // only for quoted-printable properties: base64 photo data also ends lines with "=".
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
  const out: ImportedContact[] = [];
  let props: Prop[] | null = null;

  for (let li = 0; li < lines.length; li++) {
    let line = lines[li].trimEnd();
    if (/ENCODING=QUOTED-PRINTABLE/i.test(line.split(":")[0] ?? "")) {
      while (line.endsWith("=") && li + 1 < lines.length) line = line.slice(0, -1) + lines[++li].trimEnd();
    }
    if (/^BEGIN:VCARD$/i.test(line)) {
      props = [];
      continue;
    }
    if (/^END:VCARD$/i.test(line)) {
      if (props) out.push(toContact(props));
      props = null;
      continue;
    }
    if (!props || !line) continue;
    if (/^(item\d+\.)?(PHOTO|LOGO|SOUND|KEY)[;:]/i.test(line)) continue;
    const p = parseLine(line);
    if (!p) continue;
    if (p.params.ENCODING?.includes("quoted-printable")) p.value = decodeQuotedPrintable(p.value);
    props.push(p);
  }
  return out;
}

function toContact(props: Prop[]): ImportedContact {
  const get = (n: string) => props.filter((p) => p.name === n);
  const labelFor = (p: Prop) => {
    const label = p.group ? props.find((x) => x.group === p.group && x.name === "X-ABLABEL")?.value ?? "" : "";
    return label.toLowerCase();
  };
  const typeOf = (p: Prop) => [...(p.params.TYPE ?? []), labelFor(p)].join(" ");
  const pref = (list: Prop[], want: RegExp, avoid?: RegExp) =>
    list.find((p) => want.test(typeOf(p))) ?? list.find((p) => /pref/.test(typeOf(p)) && !(avoid && avoid.test(typeOf(p)))) ?? list.find((p) => !(avoid && avoid.test(typeOf(p)))) ?? list[0];

  let name = unescape(get("FN")[0]?.value ?? "");
  if (!name) {
    const n = (get("N")[0]?.value ?? "").split(";").map(unescape);
    name = [n[3], n[1], n[2], n[0], n[4]].filter(Boolean).join(" ").trim();
  }
  const company = unescape((get("ORG")[0]?.value ?? "").split(";")[0] ?? "");

  const phone = pref(get("TEL"), /cell|mobile|iphone/, /fax|pager/);
  const email = pref(get("EMAIL"), /home|personal/);
  const adrs = get("ADR");
  const home = adrs.find((p) => /home/.test(typeOf(p)));
  const other = adrs.find((p) => !/work/.test(typeOf(p)));
  const adr = home ?? other ?? adrs[0];

  const c: ImportedContact = { name: name || company };
  if (company && company !== c.name) c.company = company;
  if (phone) {
    const v = cleanPhone(phone.value);
    if (v) c.phone = v;
  }
  if (email) {
    const v = unescape(email.value).toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) c.email = v;
  }
  if (adr) {
    // ADR: PO box; extended; street; city; region; postal code; country
    const [, ext, street, city, region, postal, country] = adr.value.split(";").map(unescape);
    const line = [ext, street].filter(Boolean).join(" ").replace(/\s*\n\s*/g, ", ");
    const pc = (postal || "").toUpperCase().match(CA_POSTAL) ?? `${street} ${city}`.toUpperCase().match(CA_POSTAL);
    const full = [line, city, region, country && !/^canada$/i.test(country) ? country : ""].filter(Boolean).join(", ");
    if (full) c.address = full;
    if (pc) c.postal = `${pc[1]} ${pc[2]}`.toUpperCase();
    c.addressType = home ? "home" : adr === other ? "other" : "work";
  }
  const bday = get("BDAY")[0]?.value;
  if (bday && /^\d{4}-?\d{2}-?\d{2}/.test(bday)) c.birthday = bday.slice(0, 10).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
  const note = get("NOTE")[0]?.value;
  if (note) c.notes = unescape(note).slice(0, 2000);
  return c;
}

/** Minimal RFC 4180 CSV reader. */
export function parseCsvRows(t: string): string[][] {
  const rows: string[][] = [];
  let r: string[] = [];
  let f = "";
  let q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"' && t[i + 1] === '"') {
        f += '"';
        i++;
      } else if (ch === '"') q = false;
      else f += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      r.push(f);
      f = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      r.push(f);
      rows.push(r);
      r = [];
      f = "";
    } else f += ch;
  }
  if (f || r.length) {
    r.push(f);
    rows.push(r);
  }
  return rows.filter((x) => x.some((v) => v.trim()));
}

/** Parses "MM/DD/YYYY", "YYYY-MM-DD", "MM/DD/YYYY hh:mm AM" and similar into YYYY-MM-DD. */
export function toIsoDate(v: string): string | undefined {
  const t = v.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  const d = new Date(t);
  return Number.isNaN(d.getTime()) || !t ? undefined : d.toISOString().slice(0, 10);
}

/** Rows (header first) from a CSV text, or from an .xlsx sheet read by readSpreadsheet. */
export function parseRows(rows: string[][]): ImportedContact[] {
  // Some exports (LinkedIn) start with a few lines of notes before the real header row.
  const start = rows.findIndex((r) => r.some((x) => /^(first name|name|full name|e-?mail( address)?|given name)$/i.test(x.trim())));
  const R = start > 0 ? rows.slice(start) : rows;
  if (R.length < 2) return [];
  const h = R[0].map((x) => x.replace(/^\uFEFF/, "").toLowerCase().trim());
  // Earlier names win; exact header matches beat partial ones ("address" must not match "e-mail address").
  const col = (...names: string[]) => {
    for (const n of names) {
      const i = h.indexOf(n);
      if (i >= 0) return i;
    }
    for (const n of names) {
      const i = h.findIndex((x) => x.includes(n) && !(n.includes("mail") ? false : /mail/.test(x)));
      if (i >= 0) return i;
    }
    return -1;
  };
  const exact = (...names: string[]) => names.map((n) => h.indexOf(n)).find((i) => i >= 0) ?? -1;
  const ix = {
    first: col("first name", "given name", "firstname"),
    last: col("last name", "family name", "surname", "lastname"),
    name: h.indexOf("name") >= 0 ? h.indexOf("name") : col("full name", "display name", "contact name"),
    email: col("e-mail 1 - value", "email address", "e-mail address", "email", "e-mail"),
    phone: col("mobile phone", "cell", "phone 1 - value", "phone number", "mobile", "phone", "home"),
    street: col("home street", "street", "address 1 - street", "address"),
    number: exact("number", "street number", "house number", "civic number"),
    suite: exact("suite", "unit", "apt", "apartment"),
    province: exact("province", "state", "home state", "address 1 - region"),
    salutation: exact("salutation"),
    email2: exact("email2", "email 2", "e-mail 2 - value", "second email"),
    homeType: exact("housetype", "house type", "home type", "property type"),
    group: exact("group", "groups"),
    city: exact("home city", "city", "address 1 - city"),
    postal: col("home postal code", "postal", "zip", "address 1 - postal code"),
    company: col("company", "organization 1 - name", "organization"),
    birthday: col("date of birth", "birthday", "dob"),
    registered: col("date lead registered", "date registered", "registered", "date created", "connected on", "created"),
    profileUrl: exact("url", "profile url", "linkedin url", "linkedin"),
    title: exact("position", "job title", "title"),
    source: exact("source", "lead source", "reg source", "registration source"),
    leadType: exact("lead type", "type"),
    pipeline: exact("pipeline", "status", "stage", "pipeline status", "relationship"),
    tags: exact("tags", "tag"),
    description: exact("lead description", "description"),
    notes: exact("notes", "note"),
    callNotes: exact("call notes", "calls", "call log"),
    tasks: exact("tasks"),
    systemNotes: exact("system notes"),
    externalId: exact("lead id", "id", "leadid"),
  };
  const g = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  return R.slice(1).map((r) => {
    // Without a first name, a salutation ("Mr. & Mrs. Lee") reads better than a bare surname.
    const name = g(r, ix.name) || (!g(r, ix.first) && g(r, ix.salutation) ? g(r, ix.salutation) : [g(r, ix.first), g(r, ix.last)].filter(Boolean).join(" "));
    const streetOnly = g(r, ix.street);
    const num = g(r, ix.number);
    const suite = g(r, ix.suite);
    const street = streetOnly && num && !streetOnly.startsWith(num) ? `${suite ? `${suite}-` : ""}${num} ${streetOnly}` : suite && streetOnly ? `${suite}-${streetOnly}` : streetOnly;
    const city = ix.city !== ix.street ? g(r, ix.city) : "";
    const pc = (g(r, ix.postal) || street).toUpperCase().match(CA_POSTAL);
    const c: ImportedContact = { name: name || g(r, ix.company) };
    const email = g(r, ix.email).toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) c.email = email;
    const phone = cleanPhone(g(r, ix.phone));
    if (phone) c.phone = phone;
    const prov = g(r, ix.province);
    if (street) c.address = [street, city && !street.toLowerCase().includes(city.toLowerCase()) ? city : "", prov && prov !== "ON" && prov.length <= 3 ? prov : ""].filter(Boolean).join(", ");
    if (pc) c.postal = `${pc[1]} ${pc[2]}`;
    if (c.address) c.addressType = "other";
    if (city) c.city = city;
    const company = g(r, ix.company);
    if (company && company !== c.name) c.company = company;
    const bday = toIsoDate(g(r, ix.birthday));
    if (bday && !bday.startsWith("0001") && !bday.startsWith("1900")) c.birthday = bday;
    const reg = g(r, ix.registered);
    if (reg) {
      // CRM exports give "2026-09-13 15:12:54" in UTC; keep the time so the day is right in Toronto.
      const full = reg.trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/);
      c.registeredAt = full ? `${full[1]}T${full[2]}Z` : toIsoDate(reg);
    }
    const src = g(r, ix.source);
    if (src) c.source = src.slice(0, 60);
    const lt = g(r, ix.leadType);
    if (lt) c.leadType = lt.slice(0, 60);
    const pl = g(r, ix.pipeline);
    if (pl) c.pipeline = pl.slice(0, 60);
    const tags = [g(r, ix.tags), g(r, ix.group)]
      .join(",")
      .split(/[,;|]/)
      .map((t) => t.trim())
      .filter((t) => t && !/^none$/i.test(t));
    if (tags.length) c.tags = [...new Set(tags)].slice(0, 30).map((t) => t.slice(0, 40));
    const parts = [
      ["Description", g(r, ix.description)],
      ["Notes", g(r, ix.notes)],
      ["Call notes", g(r, ix.callNotes)],
      ["Tasks", g(r, ix.tasks)],
    ].filter(([, v]) => v);
    const extra: Record<string, string> = {};
    const e2 = g(r, ix.email2).toLowerCase();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e2) && e2 !== c.email) extra["Second email"] = e2;
    const ht = g(r, ix.homeType);
    if (ht) extra["Home type"] = ht.slice(0, 60);
    if (Object.keys(extra).length) c.extraFields = extra;
    if (!c.email && extra["Second email"]) {
      c.email = extra["Second email"];
      delete extra["Second email"];
    }
    const ext = g(r, ix.externalId);
    if (ext) c.externalId = ext.slice(0, 80);
    const url = g(r, ix.profileUrl);
    if (/^https?:\/\//i.test(url)) c.profileUrl = url.slice(0, 300);
    const title = g(r, ix.title);
    if (title) c.title = title.slice(0, 120);
    const crmExport = ix.description >= 0 || ix.callNotes >= 0 || ix.tasks >= 0;
    if (!crmExport && parts.length === 1) c.notes = parts[0][1].slice(0, 2000);
    else if (parts.length) c.history = parts.map(([k, v]) => `${k}:\n${v}`).join("\n\n").slice(0, 20000);
    return c;
  });
}

/** CSV exported from Gmail, Outlook, Follow Up Boss, kvCORE, AgentLocator and most CRMs. Columns are matched by name. */
export function parseCsv(text: string): ImportedContact[] {
  return parseRows(parseCsvRows(text.replace(/^\uFEFF/, "")));
}

const digitsOf = (p?: string) => (p ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");

/** Drop unusable rows and duplicates within the file. */
export function summarize(all: ImportedContact[]): ImportSummary {
  const skipped = { noName: 0, noContactInfo: 0, businessOnly: 0 };
  const seen = new Set<string>();
  const usable: ImportedContact[] = [];
  for (const c of all) {
    if (!c.name) {
      skipped.noName++;
      continue;
    }
    if (!c.email && !c.phone && !c.address && !c.profileUrl) {
      skipped.noContactInfo++;
      continue;
    }
    // A card that's only a company name with a work address and no person.
    if (c.company === undefined && c.addressType === "work" && !c.email && !c.phone) {
      skipped.businessOnly++;
      continue;
    }
    const keys = [c.email, digitsOf(c.phone).length >= 10 ? digitsOf(c.phone) : ""].filter(Boolean) as string[];
    if (keys.some((k) => seen.has(k))) continue;
    keys.forEach((k) => seen.add(k));
    usable.push(c);
  }
  return {
    total: all.length,
    usable,
    skipped,
    withAddress: usable.filter((c) => c.address).length,
    withHomeAddress: usable.filter((c) => c.addressType === "home").length,
  };
}
