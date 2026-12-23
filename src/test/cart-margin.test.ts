import { describe, expect, it } from "vitest";
import { cartCost, cartMargin } from "@/lib/cart-margin";

const buy = (product_id: string, quantity: number, unit_cost: number, at: string, extra = {}) =>
  ({ product_id, variant_id: null, quantity, unit_cost, line_total: quantity * unit_cost, expense_amount: 0, at, ...extra });
const line = (product_id: string, quantity: number, extra = {}) => ({ product_id, variant_id: null, quantity, ...extra });

describe("cartCost", () => {
  const book = [buy("a", 10, 100, "2026-01-01"), buy("a", 10, 140, "2026-02-01")];
  it("follows the cost the shop chose for the till", () => {
    expect(cartCost([line("a", 2)], book, "average").cost).toBe(240);
    expect(cartCost([line("a", 2)], book, "latest").cost).toBe(280);
    expect(cartCost([line("a", 2)], book, "first").cost).toBe(200);
  });
  it("counts the purchase's expenses", () => {
    expect(cartCost([line("a", 1)], [buy("a", 10, 100, "2026-01-01", { expense_amount: 50 })], "latest").cost).toBe(105);
  });
  it("prices a variant by its own purchases", () => {
    const b = [buy("a", 1, 10, "2026-01-01", { variant_id: "s" }), buy("a", 1, 30, "2026-01-02", { variant_id: "l" })];
    expect(cartCost([line("a", 1, { variant_id: "s" })], b, "latest").cost).toBe(10);
  });
  it("uses the profit report's average for what was never bought", () => {
    expect(cartCost([line("chai", 2)], [], "latest", new Map([["chai", 40]]))).toEqual({ cost: 80, uncosted: 0 });
  });
  it("says how many goods have no cost, but not services", () => {
    expect(cartCost([line("x", 1), line("svc", 1, { is_service: true })], [], "average")).toEqual({ cost: 0, uncosted: 1 });
  });
  it("doesn't round tiny unit costs away", () => {
    expect(cartCost([line("g", 1000)], [buy("g", 1000, 0.004, "2026-01-01", { line_total: 4 })], "latest").cost).toBe(4);
  });
});

describe("cartMargin", () => {
  it("is the total less tax and cost", () => expect(cartMargin(363, 33, 54)).toEqual({ margin: 276, percent: 83.6 }));
  it("goes negative when sold under cost", () => expect(cartMargin(100, 0, 120).margin).toBe(-20));
  it("has no percentage on an empty bill", () => expect(cartMargin(0, 0, 0).percent).toBeNull());
});
