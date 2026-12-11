/**
 * The mortgage book: one row per contact with a mortgage on file, plus filters, sorting, a summary and CSV.
 * Shared by the /mortgages page and its Excel (CSV) download so both always show the same thing.
 */
import type { Contact } from "./types";
import { MORTGAGE_FILTERS, RATE_TYPES, currentRate, estimateBalanceAtMaturity, matchesMortgage, monthsToMaturity, primeLabel } from "./mortgage";

export interface BookRow {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  lender?: string;
  product?: string;
  rateType?: string;
  rateTypeLabel: string;
  rate?: number;
  rateLabel: string;
  maturityDate?: string;
  monthsLeft?: number;
  balance?: number;
  balanceAtMaturity?: number;
  arrangedByLeo: boolean;
  missing: string[];
}

export const BOOK_FILTERS = { ...MORTGAGE_FILTERS, missing: "Missing rate or rate type" } as const;
export const BOOK_SORTS = { maturity: "Maturity", name: "Name", lender: "Lender", rate: "Rate", balance: "Balance", type: "Rate type" } as const;
export type BookSort = keyof typeof BOOK_SORTS;

export interface BookQuery {
  filter?: string;
  q?: string;
  sort?: string;
  dir?: string;
}

const hasMortgage = (c: Contact) => !!c.mortgage && Object.keys(c.mortgage).some((k) => k !== "updatedAt");

export function toRow(c: Contact, today: string, prime?: number): BookRow {
  const m = c.mortgage ?? {};
  const rate = currentRate(m, prime);
  const missing: string[] = [];
  if (!m.rateType) missing.push("rate type");
  if (rate === undefined) missing.push("rate");
  if (!m.maturityDate) missing.push("maturity");
  const offset = m.rateType && m.rateType !== "fixed" ? primeLabel(m.primeOffset) : "";
  return {
    id: c.id,
    name: c.name,
    phone: c.phone,
    email: c.email,
    lender: m.lender,
    product: m.product,
    rateType: m.rateType,
    rateTypeLabel: m.rateType ? RATE_TYPES[m.rateType as keyof typeof RATE_TYPES] ?? m.rateType : "",
    rate,
    rateLabel: rate !== undefined ? `${rate.toFixed(2)}%${offset ? ` (${offset})` : ""}` : offset,
    maturityDate: m.maturityDate,
    monthsLeft: monthsToMaturity(m, today),
    balance: m.balance,
    balanceAtMaturity: m.balanceAtMaturity ?? estimateBalanceAtMaturity(m, prime),
    arrangedByLeo: !!m.arrangedByLeo,
    missing,
  };
}

export function buildBook(contacts: Contact[], query: BookQuery, today: string, prime?: number) {
  const all = contacts.filter(hasMortgage);
  const q = (query.q ?? "").trim().toLowerCase();
  const filter = query.filter && query.filter in BOOK_FILTERS ? query.filter : "";
  let rows = all
    .filter((c) => (filter && filter !== "missing" ? matchesMortgage(c, { mortgage: filter }, today, prime) : true))
    .map((c) => toRow(c, today, prime))
    .filter((r) => (filter === "missing" ? r.missing.includes("rate") || r.missing.includes("rate type") : true))
    .filter((r) => !q || [r.name, r.lender, r.product, r.email, r.phone].join(" ").toLowerCase().includes(q));

  const sort: BookSort = query.sort && query.sort in BOOK_SORTS ? (query.sort as BookSort) : "maturity";
  const dir = query.dir === "desc" ? -1 : 1;
  const str = (a?: string, b?: string) => (a ? (b ? a.localeCompare(b) : -1) : b ? 1 : 0);
  const num = (a?: number, b?: number) => (a === undefined ? (b === undefined ? 0 : 1) : b === undefined ? -1 : a - b);
  const cmp: Record<BookSort, (a: BookRow, b: BookRow) => number> = {
    maturity: (a, b) => str(a.maturityDate, b.maturityDate),
    name: (a, b) => a.name.localeCompare(b.name),
    lender: (a, b) => str(a.lender, b.lender),
    rate: (a, b) => num(a.rate, b.rate),
    balance: (a, b) => num(a.balance, b.balance),
    type: (a, b) => str(a.rateTypeLabel || undefined, b.rateTypeLabel || undefined),
  };
  // Blank values always sink to the bottom, whichever way you sort.
  rows = rows.sort((a, b) => {
    const blankA = blank(a, sort), blankB = blank(b, sort);
    if (blankA !== blankB) return blankA ? 1 : -1;
    return dir * cmp[sort](a, b) || a.name.localeCompare(b.name);
  });

  const allRows = all.map((c) => toRow(c, today, prime));
  const within = (r: BookRow, n: number) => r.monthsLeft !== undefined && r.monthsLeft >= 0 && r.monthsLeft <= n;
  const summary = {
    clients: allRows.length,
    totalBalance: allRows.reduce((s, r) => s + (r.balance ?? 0), 0),
    renew12: allRows.filter((r) => within(r, 12)).length,
    renew6: allRows.filter((r) => within(r, 6)).length,
    passed: allRows.filter((r) => r.monthsLeft !== undefined && r.monthsLeft < 0).length,
    fixed: allRows.filter((r) => r.rateType === "fixed").length,
    variable: allRows.filter((r) => r.rateType === "variable" || r.rateType === "adjustable").length,
    heloc: allRows.filter((r) => r.rateType === "heloc").length,
    unknownType: allRows.filter((r) => !r.rateType).length,
    missingRate: allRows.filter((r) => r.missing.includes("rate") || r.missing.includes("rate type")).length,
    mine: allRows.filter((r) => r.arrangedByLeo).length,
  };
  return { rows, summary, sort, dir: dir === -1 ? "desc" : "asc", filter, lenders: countBy(allRows, (r) => r.lender), quarters: byQuarter(allRows, today) };
}

function blank(r: BookRow, s: BookSort) {
  return { maturity: !r.maturityDate, name: false, lender: !r.lender, rate: r.rate === undefined, balance: r.balance === undefined, type: !r.rateType }[s];
}

function countBy(rows: BookRow[], key: (r: BookRow) => string | undefined) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = key(r);
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Upcoming maturities (today or later) in each of the next 8 calendar quarters, starting with this one. */
export function byQuarter(rows: BookRow[], today: string): [string, number][] {
  const [y, mo] = today.split("-").map(Number);
  const start = y * 4 + Math.floor((mo - 1) / 3);
  const out: [string, number][] = [];
  for (let i = 0; i < 8; i++) {
    const qi = start + i;
    const label = `Q${(qi % 4) + 1} ${Math.floor(qi / 4)}`;
    const n = rows.filter((r) => {
      if (!r.maturityDate || r.maturityDate < today) return false;
      const [ry, rm] = r.maturityDate.split("-").map(Number);
      return ry * 4 + Math.floor((rm - 1) / 3) === qi;
    }).length;
    out.push([label, n]);
  }
  return out;
}

const cell = (v: unknown) => {
  const s = v === undefined || v === null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function bookCsv(rows: BookRow[]) {
  const head = ["Name", "Phone", "Email", "Lender", "Product", "Rate type", "Current rate %", "Maturity date", "Months to maturity", "Balance", "Est. balance at maturity", "Arranged by Leo", "Missing"];
  const lines = rows.map((r) =>
    [r.name, r.phone, r.email, r.lender, r.product, r.rateTypeLabel, r.rate, r.maturityDate, r.monthsLeft, r.balance, r.balanceAtMaturity, r.arrangedByLeo ? "Yes" : "No", r.missing.join(", ")].map(cell).join(","),
  );
  // BOM so Excel opens accented names correctly.
  return "﻿" + [head.join(","), ...lines].join("\r\n") + "\r\n";
}
