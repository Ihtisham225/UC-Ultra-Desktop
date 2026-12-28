import { describe, expect, it } from "vitest";
import { billCustomerType, customerTypeOf, matchesCustomerType, partyInLedgerKey, usesCustomerTypes } from "@/lib/customer-type";
import { RETAIL_TILL, WHOLESALE_TILL } from "@/lib/order-types";
import { ofOpenShop } from "@/lib/queueShop";

const tills = (w: boolean, r: boolean) => [{ key: WHOLESALE_TILL, label: "W", enabled: w }, { key: RETAIL_TILL, label: "R", enabled: r }];

describe("customer types", () => {
  it("are only for a cloth shop with both tills on", () => {
    expect(usesCustomerTypes({ store_type: "cloth", order_types: tills(true, true) })).toBe(true);
    expect(usesCustomerTypes({ store_type: "cloth", order_types: tills(true, false) })).toBe(false);
    expect(usesCustomerTypes({ store_type: "phone", order_types: tills(true, true) })).toBe(false);
  });
  it("read anything unknown as not set", () => {
    expect(customerTypeOf("retail")).toBe("retail");
    expect(customerTypeOf("vip")).toBeNull();
  });
  it("count a walk-in's bill as its till's kind, and a customer's as theirs", () => {
    expect(billCustomerType(undefined, WHOLESALE_TILL)).toBe("wholesale");
    expect(billCustomerType("retail", WHOLESALE_TILL)).toBe("retail");
    expect(billCustomerType(null, null)).toBeNull();
  });
  it("never call a supplier \"not set\"", () => {
    expect(matchesCustomerType("none", null)).toBe(true);
    expect(matchesCustomerType("none", undefined)).toBe(false);
    expect(matchesCustomerType("all", undefined)).toBe(true);
  });
  it("find the party in a ledger key", () => {
    expect(partyInLedgerKey("owed_to_me|party:abc")).toBe("abc");
    expect(partyInLedgerKey("owed_to_me|name:ali")).toBeNull();
  });
});

describe("a till used by two branches", () => {
  it("uploads only the open branch's rows", () => {
    expect(ofOpenShop({ payload: { shop_id: "a" } }, "a")).toBe(true);
    expect(ofOpenShop({ payload: { shop_id: "a" } }, "b")).toBe(false);
  });
  it("still sends a row that doesn't say whose it is", () => expect(ofOpenShop({ payload: { id: "1" } }, "b")).toBe(true));
});
