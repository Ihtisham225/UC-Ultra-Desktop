/**
 * The rules behind Settings → Features (till closing, instalments, wholesale,
 * repairs), reorder suggestions, reminders and the bill's bank QR. The same
 * files run on the server, so a change here is a change there.
 */
import { describe, expect, it } from "vitest";
import { applyPaid, buildSchedule, dueDateAt } from "@/lib/instalments";
import { overLimitBy, specialPriceFor, validWholesale, variantWholesale } from "@/lib/price-levels";
import { pricingFromRows } from "@/lib/localCustomerPricing";
import { crc16, raastForBill, raastProblem, raastWithAmount, parseEmv } from "@/lib/raast-qr";
import { daysLeft, suggestedQty } from "@/lib/reorder";
import { warrantyUntil } from "@/lib/repairs";
import { featuresOf, hasFeature } from "@/lib/shop-features";
import { waitingIn } from "@/lib/uploadFirst";

describe("instalments", () => {
  it("add up to the bill exactly, the odd rupees on one of them", () => {
    const rows = buildSchedule(5320, 6, "2027-01-27", "monthly");
    expect(rows).toHaveLength(6);
    expect(Math.round(rows.reduce((a, r) => a + r.amount, 0) * 100)).toBe(532000);
  });
  it("keep to the last day of a short month", () => {
    expect(dueDateAt("2027-01-31", "monthly", 1)).toBe("2027-02-28");
    expect(dueDateAt("2027-01-31", "monthly", 2)).toBe("2027-03-31");
  });
  it("fill from the first one on as money comes in", () => {
    const rows = applyPaid(buildSchedule(300, 3, "2027-01-01", "monthly"), 150, "2027-02-15");
    expect(rows.map((r) => r.paid)).toEqual([100, 50, 0]);
  });
});

describe("what a customer pays", () => {
  const item = { product_id: "p", variant_id: null, ordinary: 500, wholesale: 450 };
  it("their own price beats wholesale, wholesale beats the ordinary one", () => {
    expect(specialPriceFor({ level: "wholesale", prices: [{ product_id: "p", variant_id: null, price: 420 }] }, item)).toEqual({ price: 420, source: "customer" });
    expect(specialPriceFor({ level: "wholesale", prices: [] }, item)).toEqual({ price: 450, source: "wholesale" });
    expect(specialPriceFor({ level: null, prices: [] }, item)).toBeNull();
    expect(specialPriceFor(null, item)).toBeNull();
  });
  it("wholesale never costs more than a discount anyone gets", () => {
    expect(specialPriceFor({ level: "wholesale", prices: [] }, { ...item, ordinary: 400 })).toBeNull();
  });
  it("a price for the product covers a size with none of its own", () => {
    const c = { level: null, prices: [{ product_id: "p", variant_id: null, price: 10 }, { product_id: "p", variant_id: "big", price: 12 }] };
    expect(specialPriceFor(c, { ...item, variant_id: "small" })?.price).toBe(10);
    expect(specialPriceFor(c, { ...item, variant_id: "big" })?.price).toBe(12);
  });
  it("a wholesale price above the ordinary one is none", () => {
    expect(validWholesale(100, 100)).toBeNull();
    expect(variantWholesale(100, 90, 200)).toBe(180);
  });
  it("warns only past the limit, and only for what is left unpaid", () => {
    expect(overLimitBy({ credit_limit: 1000, balance: 900 }, 200)).toBe(100);
    expect(overLimitBy({ credit_limit: 1000, balance: 900 }, 0)).toBe(0);
    expect(overLimitBy({ credit_limit: null, balance: 9e9 }, 200)).toBe(0);
    expect(overLimitBy({ credit_limit: 0, balance: 0 }, 1)).toBe(1);
  });
});

describe("customer pricing from the till's own store", () => {
  const rows = {
    suppliers: [{ id: "c", price_level: "wholesale", credit_limit: "5000" }],
    customer_prices: [{ party_id: "c", product_id: "p", variant_id: null, price: "42.5" }, { party_id: "other", product_id: "p", variant_id: null, price: "1" }],
    sales: [{ id: "s1", customer_id: "c", created_at: "2026-12-01T10:00:00Z" }, { id: "s2", customer_id: "c", created_at: "2026-12-20T10:00:00Z" }, { id: "s3", customer_id: "x", created_at: "2026-12-25T10:00:00Z" }],
    sale_items: [
      { sale_id: "s2", product_id: "p", variant_id: null, quantity: 1, unit_price: 48 },
      { sale_id: "s1", product_id: "p", variant_id: null, quantity: 1, unit_price: 50 },
      { sale_id: "s3", product_id: "p", variant_id: null, quantity: 1, unit_price: 9 },
    ],
    debts: [
      // The stored paid figure is stale: a payment was taken here since.
      { id: "d1", party_id: "c", direction: "owed_to_me", amount: 1000, paid_amount: 0 },
      { id: "d2", party_id: "c", direction: "i_owe", amount: 100, paid_amount: 0 },
      { id: "d3", party_id: "x", direction: "owed_to_me", amount: 777, paid_amount: 0 },
    ],
    debt_payments: [{ debt_id: "d1", kind: "payment", amount: 300, discount: 50 }, { debt_id: "d1", kind: "increase", amount: 200 }],
  };
  it("reads the customer's own prices, last price and net balance", () => {
    const c = pricingFromRows("c", rows)!;
    expect(c).toMatchObject({ level: "wholesale", credit_limit: 5000, balance: 550 });
    expect(c.prices).toEqual([{ product_id: "p", variant_id: null, price: 42.5 }]);
    expect(c.last.p.price).toBe(48);
  });
  it("is null for someone this till doesn't have", () => expect(pricingFromRows("nobody", rows)).toBeNull());
});

describe("the bank's QR", () => {
  const body = "000201010211" + "5204541153035865802PK5904Shop6304";
  const code = body + crc16(body);
  it("matches the published CRC check value", () => expect(crc16("123456789")).toBe("29B1"));
  it("takes a whole code and refuses a damaged one", () => {
    expect(raastProblem(code)).toBeNull();
    expect(raastProblem(code.replace("Shop", "Shoq"))).toMatch(/mistake/);
    expect(raastProblem("https://example.com")).toMatch(/isn't a bank/);
  });
  it("puts the amount in without touching who is paid", () => {
    const f = parseEmv(raastWithAmount(code, 5320.5))!;
    expect(f.find((x) => x.tag === "54")?.value).toBe("5320.5");
    expect(f.find((x) => x.tag === "59")?.value).toBe("Shop");
  });
  it("prints nothing on a paid bill", () => {
    const s = { payload: code, with_amount: false, label: "" };
    expect(raastForBill(s, 0)).toBeNull();
    expect(raastForBill(s, 10)).toBe(code);
  });
});

describe("reorder, warranty, switches", () => {
  it("covers the days asked for, less what is here and on order", () => {
    expect(suggestedQty({ used: 60, days: 30, stock: 10, on_order: 5, low: 0 }, 14)).toBe(13);
    expect(suggestedQty({ used: 0, days: 30, stock: 1, on_order: 0, low: 5 }, 14)).toBe(4);
    // Below zero is goods that came before their bill.
    expect(suggestedQty({ used: 30, days: 30, stock: -8, on_order: 0, low: 0 }, 10)).toBe(10);
    expect(daysLeft({ used: 60, days: 30, stock: 10 })).toBe(5);
  });
  it("a warranty runs from the day of sale; none means none", () => {
    expect(warrantyUntil("2026-12-27", 0)).toBeNull();
    expect(warrantyUntil("2026-12-27", 30)).toBe("2027-01-26");
  });
  it("every feature is off until the shop turns it on", () => {
    expect(Object.values(featuresOf(null)).some(Boolean)).toBe(false);
    expect(hasFeature({ extra_features: { wholesale: true } }, "wholesale")).toBe(true);
  });
  it("a row stuck for over a day doesn't stop the till closing", () => {
    const now = Date.now();
    const q = [{ table: "sales", queuedAt: now - 1000 }, { table: "sales", queuedAt: now - 2 * 86_400_000 }, { table: "products", queuedAt: now }];
    expect(waitingIn(q, ["sales"], now)).toBe(1);
  });
});
