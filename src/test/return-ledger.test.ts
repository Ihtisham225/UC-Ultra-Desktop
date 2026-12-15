import { describe, expect, it } from "vitest";
import { returnGoesToLedger, returnLedgerEffect } from "@/lib/return-ledger";

describe("where a return's refund starts", () => {
  it("goes on the ledger for goods from a credit bill still owed", () => {
    expect(returnGoesToLedger({ owes: 1000, on_credit: true })).toBe(true);
  });
  it("goes on the ledger with no bill named, when the customer owes", () => {
    expect(returnGoesToLedger({ owes: 1000, on_credit: null })).toBe(true);
  });
  it("is cash for a bill paid at the till, even if they owe on another", () => {
    expect(returnGoesToLedger({ owes: 1000, on_credit: false })).toBe(false);
  });
  it("is cash when nothing is owed any more, or nobody is known", () => {
    expect(returnGoesToLedger({ owes: 0, on_credit: true })).toBe(false);
    expect(returnGoesToLedger(null)).toBe(false);
    expect(returnGoesToLedger(undefined)).toBe(false);
  });
});

describe("what it does to the balance", () => {
  it("settles part, all, or more than is owed", () => {
    expect(returnLedgerEffect(300, 1000)).toEqual({ settles: 300, stillOwes: 700, credit: 0 });
    expect(returnLedgerEffect(1000, 1000)).toEqual({ settles: 1000, stillOwes: 0, credit: 0 });
    expect(returnLedgerEffect(500, 100)).toEqual({ settles: 100, stillOwes: 0, credit: 400 });
  });
});
