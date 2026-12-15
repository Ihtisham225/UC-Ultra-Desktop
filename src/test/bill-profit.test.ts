import { describe, it, expect } from "vitest";
import { billProfit } from "@/lib/bill-profit";
import { computePnl } from "@/lib/pnl";

const costs = new Map([["oil", 600], ["filter", 150], ["v-4l", 2200]]);

describe("billProfit", () => {
  it("is the total less tax and the cost of what was sold", () => {
    const p = billProfit({ total: 1100, tax: 100, items: [{ product_id: "oil", quantity: 1 }, { product_id: "filter", quantity: 1 }] }, costs);
    expect(p).toEqual({ profit: 250, percent: 25, uncosted: 0 });
  });

  it("costs a variant at its own cost, not its product's", () => {
    expect(billProfit({ total: 2500, tax: 0, items: [{ product_id: "oil", variant_id: "v-4l", quantity: 1 }] }, costs).profit).toBe(300);
  });

  it("takes a refund off and gives back the cost of what came back", () => {
    const p = billProfit({
      total: 2000, tax: 0, items: [{ product_id: "oil", quantity: 2 }],
      returns: [{ total_refund: 1000, items: [{ product_id: "oil", quantity: 1 }] }],
    }, costs);
    expect(p.profit).toBe(400);
    expect(p.percent).toBe(40);
  });

  it("a bill returned in full earned nothing, and has no percentage", () => {
    const p = billProfit({
      total: 1000, tax: 0, items: [{ product_id: "oil", quantity: 1 }],
      returns: [{ total_refund: 1000, items: [{ product_id: "oil", quantity: 1 }] }],
    }, costs);
    expect(p).toEqual({ profit: 0, percent: null, uncosted: 0 });
  });

  it("flags an item never bought, but not a service", () => {
    const items = [{ product_id: "mystery", quantity: 1 }, { product_id: "labour", quantity: 1 }];
    expect(billProfit({ total: 500, tax: 0, items }, costs, new Set(["labour"])).uncosted).toBe(1);
  });

  it("shows a loss", () => {
    expect(billProfit({ total: 500, tax: 0, items: [{ product_id: "oil", quantity: 1 }] }, costs).profit).toBe(-100);
  });

  it("adds up to the P&L's gross profit", () => {
    const bills = [
      { subtotal: 1200, total: 1250, tax: 100, items: [{ product_id: "oil", quantity: 1.5 }] },
      { subtotal: 900, total: 900, tax: 0, items: [{ product_id: "filter", quantity: 4 }] },
    ];
    const returns = [{ total_refund: 225, items: [{ product_id: "filter", quantity: 1 }] }];
    const pnl = computePnl({
      sales: bills, returns,
      purchaseItems: [{ product_id: "oil", quantity: 10, unit_cost: 600 }, { product_id: "filter", quantity: 10, unit_cost: 150 }],
      expenses: 0, payroll: 0,
    });
    const sum = billProfit(bills[0], costs).profit + billProfit({ ...bills[1], returns }, costs).profit;
    expect(sum).toBe(pnl.grossProfit);
  });
});
