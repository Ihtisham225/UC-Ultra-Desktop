import { describe, expect, it } from "vitest";
import { bounceShares, chequeLeft, chequeRowLeft, paidInParts } from "@/lib/cheques";

describe("a cheque paid in parts", () => {
  it("knows what is left, to the paisa", () => {
    expect(chequeLeft({ amount: 100, paid_amount: 33.33 })).toBe(66.67);
    expect(chequeLeft({ amount: 0.3, paid_amount: 0.1 + 0.2 })).toBe(0);
    // An older server sends no paid_amount.
    expect(chequeLeft({ amount: 100 })).toBe(100);
    expect(chequeRowLeft({ amount: "100.00", payments: [{ amount: "40.00" }, { amount: "10.50" }] })).toBe(49.5);
  });

  it("tells one its payments completed from one the bank cleared", () => {
    expect(paidInParts({ status: "cleared", amount: 100, paid_amount: 100 })).toBe(true);
    expect(paidInParts({ status: "cleared", amount: 100, paid_amount: 40 })).toBe(false);
    expect(paidInParts({ status: "cleared", amount: 100 })).toBe(false);
    expect(paidInParts({ status: "pending", amount: 100, paid_amount: 40 })).toBe(false);
  });
});

describe("what a bounce puts back", () => {
  it("is everything when nothing was paid", () => {
    expect(bounceShares(0, [30, 50], [5], [15])).toEqual({ settled: [30, 50], setOff: [5], credit: [15] });
  });

  it("is only the unpaid rest, the oldest bills staying settled", () => {
    expect(bounceShares(40, [30, 50], [], [20])).toEqual({ settled: [0, 40], setOff: [], credit: [20] });
    expect(bounceShares(90, [30, 50], [5], [15])).toEqual({ settled: [0, 0], setOff: [0], credit: [10] });
  });

  it("always adds up to the cheque less what was paid", () => {
    for (const paid of [0, 0.01, 29.99, 30, 77.77, 80, 84.5, 99.99]) {
      const s = bounceShares(paid, [30, 50], [5], [15]);
      const total = [...s.settled, ...s.setOff, ...s.credit].reduce((a, n) => a + n, 0);
      expect(total).toBeCloseTo(100 - paid, 2);
    }
  });
});
