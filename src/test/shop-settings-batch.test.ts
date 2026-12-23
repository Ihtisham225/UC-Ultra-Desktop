import { afterEach, describe, expect, it } from "vitest";
import { posCostBasis, posCostLabel, posCosts } from "@/lib/pos-cost";
import { billTaxRate, salesTax, taxRateOf } from "@/lib/sales-tax";
import { goodsFromLineTotal, purchaseLineTax, purchaseTotals, splitCharges } from "@/lib/purchase-tax";
import { printHead, printHeadHtml, setPrintHeader } from "@/lib/print-header";
import { areaKey, areaOf, areaOptions, locationMatches } from "@/lib/party-location";

describe("till cost basis", () => {
  const lines = [
    { product_id: "p", quantity: 10, unit_cost: 40, expense_amount: 40, at: "2026-12-14T10:00:00Z" },
    { product_id: "p", quantity: 10, unit_cost: 30, expense_amount: 0, at: "2026-11-13T10:00:00Z" },
  ];
  it("latest, first and average are landed costs", () => {
    expect(posCosts(lines, "latest").get("p")).toBe(44);
    expect(posCosts(lines, "first").get("p")).toBe(30);
    expect(posCosts(lines, "average").get("p")).toBe(37);
  });
  it("an unset shop keeps the average", () => {
    expect(posCostBasis(undefined)).toBe("average");
    expect(posCostLabel("latest")).toBe("Last cost");
  });
});

describe("sales tax", () => {
  it("is added on the discounted subtotal", () => expect(salesTax(60, 5)).toBe(3));
  it("reads a typed rate safely", () => {
    expect(taxRateOf("")).toBe(0);
    expect(taxRateOf("250")).toBe(100);
  });
  it("works a stored bill's rate back out", () => {
    expect(billTaxRate({ subtotal: 60, discount: 0, total: 63 }, 10)).toBe(5);
    expect(billTaxRate({ subtotal: 60, discount: 0, total: 60 }, 10)).toBe(0);
  });
});

describe("purchase tax", () => {
  it("splits the stored charge back into tax and expenses", () => {
    expect(purchaseLineTax(400, 5)).toBe(20);
    expect(splitCharges({ expense_amount: 40, tax_amount: 20 })).toEqual({ tax: 20, expenses: 20 });
  });
  it("adds up like the server", () => {
    expect(purchaseTotals([{ goods: 400, expense_amount: 40, tax_amount: 20 }])).toEqual({ subtotal: 400, tax: 20, expenses: 20, total: 440 });
  });
  it("a typed line total gives back its goods", () => expect(goodsFromLineTotal(230, 5, 20)).toBe(200));
});

describe("print header", () => {
  afterEach(() => setPrintHeader(null, null));
  it("unset: each slip's own logo switch decides", () => {
    setPrintHeader(null, "logo.png");
    expect(printHead("Shop")).toEqual({ logo: null, name: "Shop" });
    expect(printHead("Shop", "own.png")).toEqual({ logo: "own.png", name: "Shop" });
  });
  it("name, logo, both", () => {
    setPrintHeader("name", "l.png");
    expect(printHead("Shop", "l.png")).toEqual({ logo: null, name: "Shop" });
    setPrintHeader("logo", "l.png");
    expect(printHead("Shop")).toEqual({ logo: "l.png", name: null });
    expect(printHeadHtml("A & B", (n) => n)).toContain('alt="A &amp; B"');
    setPrintHeader("both", "l.png");
    expect(printHead("Shop")).toEqual({ logo: "l.png", name: "Shop" });
  });
  it("never prints a blank heading when no logo was uploaded", () => {
    setPrintHeader("logo", null);
    expect(printHead("Shop")).toEqual({ logo: null, name: "Shop" });
  });
});

describe("areas", () => {
  it("case and spacing don't split an area", () => {
    expect(areaKey(" mingora")).toBe(areaKey("Mingora"));
    expect(areaOptions([{ city: "Mingora" }, { city: " mingora" }, {}]).map((a) => a.count)).toEqual([2]);
  });
  it("falls back to the address and is searchable", () => {
    expect(areaOf({ address: "Main Bazaar" })).toBe("Main Bazaar");
    expect(locationMatches({ address: "Main Bazaar", city: "Mingora" }, "bazaar")).toBe(true);
  });
});

describe("tax on the whole purchase bill", () => {
  it("is a % of goods + the lines' tax, as the supplier's invoice adds it", async () => {
    const { billTaxAmount, billTaxBase } = await import("@/lib/purchase-tax");
    // MAL invoice: 317,506.49 after the line taxes, income tax 0.10%.
    expect(billTaxAmount(billTaxBase([{ goods: 269073.3, tax: 48433.19 }]), 0.1)).toBe(317.51);
  });
  it("spreads over the lines by value, the cents on the last", async () => {
    const { spreadBillTax } = await import("@/lib/purchase-tax");
    expect(spreadBillTax([{ goods: 100, tax: 0 }, { goods: 200, tax: 0 }], 10)).toEqual([3.33, 6.67]);
    expect(spreadBillTax([{ goods: 100, tax: 0 }], 0)).toEqual([0]);
  });
  it("prints as its own line beside the lines' tax", async () => {
    const { purchaseTaxRows } = await import("@/lib/purchase-receipt");
    expect(purchaseTaxRows({ tax: 120, bill_tax_label: "Income tax", bill_tax_rate: 0.1, bill_tax_amount: 20 }))
      .toEqual([{ label: "Tax", amount: 100 }, { label: "Income tax 0.1%", amount: 20 }]);
  });
});

describe("numbering locks", () => {
  it("reads the stored locks, order numbers from their own column", async () => {
    const { lockedMap } = await import("@/lib/numbering-locks");
    const m = lockedMap(null, { return: "2026-12-21", bogus: "x", receipt: "y" });
    expect(m.return).toBe(true);
    expect(m.receipt).toBe(false);
    expect(m.delivery_order).toBe(false);
    expect(lockedMap(new Date(), null).receipt).toBe(true);
  });
});
