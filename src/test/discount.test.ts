import { describe, expect, it } from "vitest";
import {
  billSaving, lineDiscount, offLabel, offPercent, productSellingPrice, storedListPrice,
  validDiscounted, variantSellingPrice,
} from "@/lib/discount";

describe("discounted prices", () => {
  it("works out the % off (the client's own example)", () => {
    expect(offPercent(8000, 4000)).toBe(50);
    expect(offLabel(offPercent(8000, 4000))).toBe("50% OFF");
    expect(offPercent(300, 199)).toBe(33.7);
    expect(offLabel(33.7, false)).toBe("33.7% off");
  });

  it("is no discount when the price isn't lower", () => {
    expect(offPercent(8000, 8000)).toBeNull();
    expect(offPercent(8000, 9000)).toBeNull();
    expect(validDiscounted(8000, 8000)).toBeNull();
    expect(validDiscounted(8000, null)).toBeNull();
    expect(validDiscounted(8000, 4000)).toBe(4000);
  });

  it("sells at the discounted price only while the shop's switch is on", () => {
    expect(productSellingPrice(true, 8000, 4000)).toEqual({ price: 4000, list_price: 8000 });
    expect(productSellingPrice(false, 8000, 4000)).toEqual({ price: 8000, list_price: null });
    expect(productSellingPrice(true, 8000, null)).toEqual({ price: 8000, list_price: null });
  });

  it("gives variants the product's discount, and the same % off their own price", () => {
    // No price of its own: the product's prices.
    expect(variantSellingPrice(true, 8000, 4000, null)).toEqual({ price: 4000, list_price: 8000 });
    // Its own price: 50% off that too.
    expect(variantSellingPrice(true, 8000, 4000, 9000)).toEqual({ price: 4500, list_price: 9000 });
    // Switch off: its own price, untouched.
    expect(variantSellingPrice(false, 8000, 4000, 9000)).toEqual({ price: 9000, list_price: null });
  });

  it("stores the original on a bill line only when it was sold below it", () => {
    expect(storedListPrice(8000, 4000)).toBe(8000);
    expect(storedListPrice(8000, 8000)).toBeNull();
    expect(storedListPrice(null, 4000)).toBeNull();
  });

  it("shows a line's discount per billed unit and adds up what was saved", () => {
    // Stored in base units: litres at 250, normally 500, billed as 4-litre bottles.
    const line = { unit_price: 250, quantity: 8, list_price: 500, unit_factor: 4 };
    expect(lineDiscount(line)).toEqual({ originalUnitPrice: 2000, pct: 50, saved: 2000 });
    expect(lineDiscount({ unit_price: 4000, quantity: 1, list_price: null })).toBeNull();
    expect(billSaving([line, { unit_price: 4000, quantity: 2, list_price: 8000 }])).toBe(10000);
  });
});
