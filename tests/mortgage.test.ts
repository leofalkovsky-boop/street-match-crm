import { describe, expect, it } from "vitest";
import { currentRate, estimateBalanceAtMaturity, matchesMortgage, monthsToMaturity, paymentFor, primeLabel } from "@/lib/mortgage";
import type { Contact } from "@/lib/types";

describe("mortgage helpers", () => {
  it("variable rate follows prime", () => {
    expect(currentRate({ rateType: "variable", primeOffset: -0.9 }, 4.95)).toBe(4.05);
    expect(currentRate({ rateType: "fixed", rate: 4.29 }, 4.95)).toBe(4.29);
    expect(primeLabel(-0.9)).toBe("Prime − 0.90%");
  });

  it("months to maturity", () => {
    expect(monthsToMaturity({ maturityDate: "2027-06-01" }, "2026-12-11")).toBe(5);
    expect(monthsToMaturity({ maturityDate: "2026-11-01" }, "2026-12-11")).toBe(-2);
  });

  it("Canadian fixed payment matches the standard figure", () => {
    // $500,000 at 5% over 25 years, semi-annual compounding: about $2,908.02/month
    expect(Math.round(paymentFor(500_000, 5, 25) * 100) / 100).toBeCloseTo(2908.02, 0);
  });

  it("estimates balance at maturity", () => {
    const est = estimateBalanceAtMaturity({ rateType: "fixed", rate: 5, balance: 500_000, balanceDate: "2026-01-01", maturityDate: "2031-01-01", amortizationYears: 25 })!;
    // After 5 of 25 years, roughly $440k remains
    expect(est).toBeGreaterThan(430_000);
    expect(est).toBeLessThan(450_000);
  });

  it("filters", () => {
    const c = { mortgage: { rateType: "variable", primeOffset: -0.75, maturityDate: "2027-03-01", lender: "TD" } } as unknown as Contact;
    expect(matchesMortgage(c, { mortgage: "renew-6" }, "2026-12-11", 4.95)).toBe(true);
    expect(matchesMortgage(c, { mortgage: "fixed" }, "2026-12-11", 4.95)).toBe(false);
    expect(matchesMortgage(c, { rateMax: "4.5" }, "2026-12-11", 4.95)).toBe(true);
    expect(matchesMortgage(c, { lender: "rbc" }, "2026-12-11", 4.95)).toBe(false);
    expect(matchesMortgage({} as Contact, { mortgage: "none" }, "2026-12-11")).toBe(true);
  });
});
