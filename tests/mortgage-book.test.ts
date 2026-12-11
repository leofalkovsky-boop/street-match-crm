import { describe, expect, it } from "vitest";
import { bookCsv, buildBook } from "@/lib/mortgage-book";
import type { Contact } from "@/lib/types";

const c = (id: string, name: string, mortgage?: Contact["mortgage"]) => ({ id, name, mortgage }) as Contact;
const contacts = [
  c("1", "Ann Fixed", { lender: "TD", rateType: "fixed", rate: 4.29, maturityDate: "2027-03-01", balance: 400000 }),
  c("2", "Bob Var", { lender: "RBC", rateType: "variable", primeOffset: -0.9, maturityDate: "2027-11-01" }),
  c("3", "Cal Old", { lender: "TD", maturityDate: "2024-05-01", arrangedByLeo: true }),
  c("4", "Dee None"),
];
const today = "2026-12-11";

describe("mortgage book", () => {
  it("lists only mortgage clients, soonest maturity first", () => {
    const b = buildBook(contacts, {}, today, 4.45);
    expect(b.rows.map((r) => r.name)).toEqual(["Cal Old", "Ann Fixed", "Bob Var"]);
    expect(b.summary).toMatchObject({ clients: 3, renew12: 2, renew6: 1, passed: 1, fixed: 1, variable: 1, missingRate: 1, totalBalance: 400000 });
  });
  it("filters fixed, variable, 12 months and missing details", () => {
    expect(buildBook(contacts, { filter: "fixed" }, today).rows.map((r) => r.id)).toEqual(["1"]);
    expect(buildBook(contacts, { filter: "variable" }, today).rows.map((r) => r.id)).toEqual(["2"]);
    expect(buildBook(contacts, { filter: "renew-12" }, today).rows.map((r) => r.id)).toEqual(["1", "2"]);
    expect(buildBook(contacts, { filter: "missing" }, today, 4.45).rows.map((r) => r.id)).toEqual(["3"]);
  });
  it("variable rate follows prime; sorting by rate keeps blanks last", () => {
    const b = buildBook(contacts, { sort: "rate", dir: "desc" }, today, 4.45);
    expect(b.rows.map((r) => r.id)).toEqual(["1", "2", "3"]);
    expect(b.rows[1].rateLabel).toBe("3.55% (Prime − 0.90%)");
  });
  it("makes a CSV Excel can open", () => {
    const csv = bookCsv(buildBook(contacts, { q: "td" }, today).rows);
    expect(csv.startsWith("﻿Name,")).toBe(true);
    expect(csv.trim().split("\r\n")).toHaveLength(3);
  });
});
