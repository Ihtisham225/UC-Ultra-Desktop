import { describe, expect, it } from "vitest";
import { billDiscount, saleChoices, searchChoices } from "@/lib/manual-sale";

const products = [
  { id: "p1", name: "ZIC X5", price: 1000, barcode: "111", variants: [
    { id: "v4", name: "4 LTR", price_override: 4000, barcode: "444" },
    { id: "v10", name: "10 LTR", price_override: null, barcode: null },
  ] },
  { id: "p2", name: "Oil Filter", price: 500, barcode: "222", variants: [] },
];

describe("record a sale: sizes", () => {
  it("offers a product with sizes only as its sizes, never bare", () => {
    expect(saleChoices(products).map((c) => [c.product_id, c.variant_id, c.name, c.price])).toEqual([
      ["p1", "v4", "ZIC X5 — 4 LTR", 4000],
      ["p1", "v10", "ZIC X5 — 10 LTR", 1000],
      ["p2", null, "Oil Filter", 500],
    ]);
  });

  it("finds a size by words in any order, and by its own barcode", () => {
    const all = saleChoices(products);
    expect(searchChoices(all, "10 zic").map((c) => c.variant_id)).toEqual(["v10"]);
    expect(searchChoices(all, "444").map((c) => c.variant_id)).toEqual(["v4"]);
    expect(searchChoices(all, "  ")).toEqual([]);
  });
});

describe("record a sale: discount", () => {
  it("takes an amount or a percentage", () => {
    expect(billDiscount(2000, "amount", "150")).toBe(150);
    expect(billDiscount(2000, "percent", "7.5")).toBe(150);
    expect(billDiscount(99.99, "percent", "33.33")).toBe(33.33);
  });
  it("is never negative and never more than the goods", () => {
    expect(billDiscount(2000, "amount", "5000")).toBe(2000);
    expect(billDiscount(2000, "percent", "150")).toBe(2000);
    expect(billDiscount(2000, "amount", "-5")).toBe(0);
    expect(billDiscount(2000, "amount", "")).toBe(0);
  });
});
