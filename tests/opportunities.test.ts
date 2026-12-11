import { describe, expect, it } from "vitest";
import { findOpportunities, summary } from "@/lib/opportunities";
import type { Contact } from "@/lib/types";

const c = (id: string, mortgage: Contact["mortgage"]) => ({ id, name: `Client ${id}`, mortgage }) as Contact;
const today = "2026-12-11";
const settings = { primeRate: 4.45, marketRates: { fixed5: 3.99, fixed3: 3.89, variableOffset: -0.9, gap: 0.5 } };

describe("opportunities", () => {
  it("flags a fixed client paying well above today's best rate, with savings", () => {
    const o = findOpportunities([c("1", { rateType: "fixed", rate: 5.49, balance: 500000, amortizationYears: 22, maturityDate: "2028-06-01" })], settings, today);
    const drop = o.find((x) => x.kind === "rate-drop")!;
    expect(drop.bestRate).toBe(3.55); // prime 4.45 - 0.90 beats the fixed rates
    expect(drop.saving).toBeGreaterThan(300);
    expect(drop.detail).toContain("interest rate differential");
  });
  it("doesn't flag a small gap", () => {
    expect(findOpportunities([c("2", { rateType: "fixed", rate: 3.9, maturityDate: "2029-01-01" })], settings, today).filter((x) => x.kind === "rate-drop")).toHaveLength(0);
  });
  it("finds renewals, rate holds, variable discounts and past maturities", () => {
    const o = findOpportunities(
      [
        c("a", { maturityDate: "2027-02-01" }),
        c("b", { maturityDate: "2027-05-20" }),
        c("v", { rateType: "variable", primeOffset: -0.3, maturityDate: "2029-01-01" }),
        c("p", { maturityDate: "2024-03-01" }),
      ],
      settings,
      today,
    );
    expect(o.map((x) => `${x.contactId}:${x.kind}`).sort()).toEqual(["a:renew-now", "b:rate-hold", "p:matured", "v:rate-drop", "v:variable-discount"].sort());
    expect(summary(o)).toContain("1 client is paying");
  });
});
