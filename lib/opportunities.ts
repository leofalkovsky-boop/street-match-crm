/**
 * Sales opportunities in Leo's mortgage book: clients paying well above today's rates, renewals coming up,
 * variable discounts that could be beaten, and past maturities worth a check-in.
 * Today's market rates are entered by Leo on the Opportunities page (kept in settings).
 */
import type { Contact, Settings } from "./types";
import { currentRate, monthsToMaturity, paymentFor, round2 } from "./mortgage";

export interface MarketRates {
  /** Best 5-year fixed rate Leo can offer today, % */
  fixed5?: number;
  /** Best 3-year fixed, % */
  fixed3?: number;
  /** Best 5-year variable as prime ± this, e.g. -0.9 */
  variableOffset?: number;
  /** Flag clients paying at least this much above today's best rate (percentage points). */
  gap?: number;
  updatedAt?: string;
}

export type OppKind = "rate-drop" | "renew-now" | "rate-hold" | "variable-discount" | "matured";

export const OPP_LABELS: Record<OppKind, { title: string; about: string }> = {
  "rate-drop": { title: "Paying more than today's rates", about: "Their rate is well above the best rate you can offer today." },
  "renew-now": { title: "Renewing within 4 months", about: "Reach them before their lender's renewal letter does." },
  "rate-hold": { title: "Renewing in 4 to 6 months", about: "Time to hold a rate for them (most holds last 120 days)." },
  "variable-discount": { title: "Variable discount you can beat", about: "Today's discount off prime is better than theirs. A switch at renewal could save them money." },
  matured: { title: "Matured: check where they renewed", about: "Their term ended. Find out who they renewed with, at what rate, and when it's up next." },
};

export interface Opportunity {
  contactId: string;
  name: string;
  phone?: string;
  email?: string;
  kind: OppKind;
  detail: string;
  /** Estimated monthly saving, when there's enough information to work it out. */
  saving?: number;
  rate?: number;
  bestRate?: number;
  maturityDate?: string;
  monthsLeft?: number;
  lender?: string;
  score: number;
}

const pct = (n: number) => `${n.toFixed(2)}%`;
const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-CA")}`;

export function bestRates(m: MarketRates, prime?: number) {
  const variable = prime !== undefined && m.variableOffset !== undefined ? round2(prime + m.variableOffset) : undefined;
  const fixed = [m.fixed5, m.fixed3].filter((x): x is number => x !== undefined);
  const bestFixed = fixed.length ? Math.min(...fixed) : undefined;
  const all = [bestFixed, variable].filter((x): x is number => x !== undefined);
  return { variable, bestFixed, best: all.length ? Math.min(...all) : undefined };
}

export function findOpportunities(contacts: Contact[], s: Pick<Settings, "primeRate"> & { marketRates?: MarketRates }, today: string): Opportunity[] {
  const m = s.marketRates ?? {};
  const gap = m.gap ?? 0.5;
  const { variable, bestFixed, best } = bestRates(m, s.primeRate);
  const out: Opportunity[] = [];

  for (const c of contacts) {
    const mg = c.mortgage;
    if (!mg || c.unsubscribedAt) continue;
    if (!Object.keys(mg).some((k) => k !== "updatedAt")) continue;
    const base = { contactId: c.id, name: c.name, phone: c.phone, email: c.email, lender: mg.lender, maturityDate: mg.maturityDate };
    const months = monthsToMaturity(mg, today);
    const rate = currentRate(mg, s.primeRate);
    const isVariable = mg.rateType === "variable" || mg.rateType === "adjustable" || mg.rateType === "heloc";

    // 1. Paying well above today's best rate.
    const compare = isVariable ? best : mg.rateType === "fixed" ? best : undefined;
    if (rate !== undefined && compare !== undefined && rate - compare >= gap && (months === undefined || months >= 0)) {
      const years = mg.amortizationYears ?? 25;
      let saving: number | undefined;
      if (mg.balance) {
        const now = mg.payment ?? paymentFor(mg.balance, rate, years, 12, !isVariable);
        saving = Math.max(0, now - paymentFor(mg.balance, compare, years, 12, compare === bestFixed));
      }
      const penalty = isVariable
        ? mg.balance
          ? `Breaking a variable usually costs about 3 months' interest (around ${dollars((mg.balance * rate) / 100 / 4)}).`
          : "Breaking a variable usually costs about 3 months' interest."
        : months !== undefined && months <= 6
          ? "They renew soon, so a switch at maturity costs nothing."
          : "Fixed: check the penalty (interest rate differential) before suggesting they break early.";
      out.push({
        ...base,
        kind: "rate-drop",
        rate,
        bestRate: compare,
        monthsLeft: months,
        saving,
        detail: `Paying ${pct(rate)} vs ${pct(compare)} today (${(rate - compare).toFixed(2)} points higher).${saving ? ` About ${dollars(saving)} a month less.` : ""} ${penalty}`,
        score: 60 + Math.min(30, (rate - compare) * 15) + (saving ? Math.min(10, saving / 50) : 0),
      });
    }

    // 2. Renewals.
    if (months !== undefined && months >= 0 && months < 4) {
      out.push({ ...base, kind: "renew-now", rate, monthsLeft: months, detail: `Matures ${mg.maturityDate}${mg.lender ? ` with ${mg.lender}` : ""}${rate !== undefined ? ` at ${pct(rate)}` : ""}. Send options before their lender's offer arrives.`, score: 95 - months * 5 });
    } else if (months !== undefined && months >= 4 && months <= 6) {
      out.push({ ...base, kind: "rate-hold", rate, monthsLeft: months, detail: `Matures ${mg.maturityDate}${mg.lender ? ` with ${mg.lender}` : ""}. A 120-day rate hold now protects them if rates rise and still lets them take a lower rate.`, score: 75 - (months - 4) * 5 });
    }

    // 3. Variable discount that today's market beats.
    if (isVariable && mg.rateType !== "heloc" && mg.primeOffset !== undefined && m.variableOffset !== undefined && mg.primeOffset - m.variableOffset >= 0.25) {
      out.push({
        ...base,
        kind: "variable-discount",
        rate,
        bestRate: variable,
        monthsLeft: months,
        detail: `Their discount is prime ${mg.primeOffset < 0 ? "−" : "+"} ${Math.abs(mg.primeOffset).toFixed(2)}%; today you can offer prime ${m.variableOffset < 0 ? "−" : "+"} ${Math.abs(m.variableOffset).toFixed(2)}%.`,
        score: 50 + (mg.primeOffset - m.variableOffset) * 20,
      });
    }

    // 4. Past maturity: they renewed somewhere. Find out where.
    if (months !== undefined && months < 0 && months >= -72) {
      out.push({ ...base, kind: "matured", monthsLeft: months, detail: `Term ended ${mg.maturityDate}${mg.lender ? ` (was with ${mg.lender})` : ""}. Ask who they renewed with, the rate and the new maturity date, then update their file.`, score: 30 + Math.max(0, 12 + months) });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/** A short text for Leo when rates change, e.g. "7 clients are paying 0.5+ points above today's best rate…". */
export function summary(opps: Opportunity[]): string {
  const drop = opps.filter((o) => o.kind === "rate-drop");
  const renew = opps.filter((o) => o.kind === "renew-now");
  const parts: string[] = [];
  if (drop.length) {
    const top = drop.slice(0, 3).map((o) => `${o.name}${o.saving ? ` (~$${Math.round(o.saving)}/mo)` : ""}`);
    parts.push(`${drop.length} client${drop.length > 1 ? "s are" : " is"} paying well above today's best rate. Top: ${top.join(", ")}.`);
  }
  if (renew.length) parts.push(`${renew.length} renew${renew.length > 1 ? "" : "s"} within 4 months.`);
  return parts.join(" ");
}
