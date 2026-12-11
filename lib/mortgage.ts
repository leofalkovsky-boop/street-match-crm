/**
 * Mortgage helpers: current rate (prime ± offset for variable), time to maturity, and an estimate of the
 * balance at maturity using Canadian rules (fixed rates compound semi-annually; variable monthly).
 */
import type { Contact, MortgageInfo } from "./types";

export const RATE_TYPES = { fixed: "Fixed", variable: "Variable", adjustable: "Adjustable (ARM)", heloc: "HELOC / readvanceable" } as const;

/** The rate they're paying now, in %. Variable/adjustable/HELOC with an offset follow prime. */
export function currentRate(m: MortgageInfo, prime?: number): number | undefined {
  if (m.rateType && m.rateType !== "fixed" && m.primeOffset !== undefined && prime !== undefined) return round2(prime + m.primeOffset);
  return m.rate;
}

export const round2 = (n: number) => Math.round(n * 100) / 100;

/** "Prime − 0.90%", "Prime + 0.50%", "Prime" */
export function primeLabel(offset?: number) {
  if (offset === undefined) return "";
  if (offset === 0) return "Prime";
  return `Prime ${offset < 0 ? "−" : "+"} ${Math.abs(offset).toFixed(2)}%`;
}

/** Whole months from `today` (YYYY-MM-DD) until maturity; negative if it has passed. */
export function monthsToMaturity(m: MortgageInfo, today: string): number | undefined {
  if (!m.maturityDate) return undefined;
  const [y1, m1, d1] = today.split("-").map(Number);
  const [y2, m2, d2] = m.maturityDate.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
}

const PER_YEAR: Record<NonNullable<MortgageInfo["paymentFrequency"]>, number> = {
  monthly: 12,
  "semi-monthly": 24,
  "bi-weekly": 26,
  "accelerated bi-weekly": 26,
  weekly: 52,
  "accelerated weekly": 52,
};

/** Effective rate per payment period from an annual nominal rate. */
function periodRate(annualPct: number, perYear: number, fixed: boolean) {
  const j = annualPct / 100;
  // Canadian fixed: compounded semi-annually, not in advance. Variable: compounded monthly.
  const effAnnual = fixed ? Math.pow(1 + j / 2, 2) - 1 : Math.pow(1 + j / 12, 12) - 1;
  return Math.pow(1 + effAnnual, 1 / perYear) - 1;
}

/** Regular payment that pays the balance off over the remaining amortization. */
export function paymentFor(balance: number, annualPct: number, years: number, perYear = 12, fixed = true) {
  const i = periodRate(annualPct, perYear, fixed);
  const n = Math.round(years * perYear);
  if (n <= 0) return balance;
  if (i === 0) return balance / n;
  return (balance * i) / (1 - Math.pow(1 + i, -n));
}

/**
 * Estimated balance at maturity. Needs the balance, its date, the maturity date, a rate, and either the
 * payment or the remaining amortization. Returns undefined when there isn't enough to go on.
 */
export function estimateBalanceAtMaturity(m: MortgageInfo, prime?: number): number | undefined {
  const rate = currentRate(m, prime);
  if (!m.balance || !m.balanceDate || !m.maturityDate || rate === undefined) return undefined;
  if (m.rateType === "heloc") return m.balance; // interest-only lines don't amortize
  const freq = m.paymentFrequency ?? "monthly";
  const perYear = PER_YEAR[freq];
  const fixed = m.rateType !== "variable" && m.rateType !== "adjustable";
  let payment = m.payment;
  if (!payment) {
    if (!m.amortizationYears) return undefined;
    payment = paymentFor(m.balance, rate, m.amortizationYears, 12, fixed);
    if (freq.startsWith("accelerated")) payment = payment / (perYear === 26 ? 2 : 4);
    else payment = (payment * 12) / perYear;
  }
  const days = (Date.parse(m.maturityDate) - Date.parse(m.balanceDate)) / 86_400_000;
  if (!(days > 0)) return m.balance;
  const periods = Math.floor((days / 365.25) * perYear);
  const i = periodRate(rate, perYear, fixed);
  let b = m.balance;
  for (let k = 0; k < periods && b > 0; k++) b = b * (1 + i) - payment;
  return Math.max(0, Math.round(b));
}

export const MORTGAGE_FILTERS = {
  any: "Has a mortgage on file",
  none: "No mortgage on file",
  fixed: "Fixed rate",
  variable: "Variable / adjustable",
  heloc: "HELOC / readvanceable",
  "renew-3": "Maturing within 3 months",
  "renew-6": "Maturing within 6 months",
  "renew-12": "Maturing within 12 months",
  "renew-past": "Maturity date passed",
  mine: "Arranged by Leo",
} as const;
export type MortgageFilter = keyof typeof MORTGAGE_FILTERS;

/** Does this contact match the mortgage filter (and optional rate range in %)? */
export function matchesMortgage(c: Contact, f: { mortgage?: string; rateMin?: string; rateMax?: string; lender?: string }, today: string, prime?: number) {
  const m = c.mortgage;
  const has = !!m && Object.keys(m).some((k) => k !== "updatedAt");
  if (f.mortgage === "none") return !has;
  if ((f.mortgage || f.rateMin || f.rateMax || f.lender) && !has) return false;
  if (!m) return true;
  const months = monthsToMaturity(m, today);
  switch (f.mortgage) {
    case "fixed":
      if (m.rateType !== "fixed") return false;
      break;
    case "variable":
      if (m.rateType !== "variable" && m.rateType !== "adjustable") return false;
      break;
    case "heloc":
      if (m.rateType !== "heloc") return false;
      break;
    case "renew-3":
    case "renew-6":
    case "renew-12":
      if (months === undefined || months < 0 || months > Number(f.mortgage.split("-")[1])) return false;
      break;
    case "renew-past":
      if (months === undefined || months >= 0) return false;
      break;
    case "mine":
      if (!m.arrangedByLeo) return false;
      break;
  }
  const r = currentRate(m, prime);
  if (f.rateMin && (r === undefined || r < Number(f.rateMin))) return false;
  if (f.rateMax && (r === undefined || r > Number(f.rateMax))) return false;
  if (f.lender && !(m.lender ?? "").toLowerCase().includes(f.lender.toLowerCase())) return false;
  return true;
}
