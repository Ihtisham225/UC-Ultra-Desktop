import { describe, expect, it } from "vitest";
import {
  billCommissionAt, commissionForDrafts, commissionLabel, commissionOn, commissionTerms,
  type CommissionBill, type CommissionSlip,
} from "@/lib/commission";

const PKT = -300;
const bill = (id: string, day: string, total: number, o: Partial<CommissionBill> = {}): CommissionBill => ({
  id, receipt_number: id, customer_name: null, created_at: `${day}T07:00:00.000Z`, total, tax: 0,
  commission_type: "percent", commission_rate: 2, returns: [], ...o,
});
const slip = (id: string, month: string, draft: boolean, commission = 0): CommissionSlip => ({
  id, period_start: `2026-${month}-01`, period_end: `2026-${month}-${month === "11" ? "30" : "31"}`, draft, commission,
});
const END = Date.UTC(2027, 0, 1);

describe("salesman commission", () => {
  it("is on the bill after discount, without its tax", () => {
    expect(billCommissionAt(bill("a", "2026-12-05", 10_700, { tax: 700 }), END)).toEqual({ base: 10_000, commission: 200 });
  });

  it("takes a refund's share back, and a fixed amount only when nothing is left", () => {
    const half = { returns: [{ created_at: "2026-12-06T07:00:00.000Z", total_refund: 5_000 }] };
    const all = { returns: [{ created_at: "2026-12-06T07:00:00.000Z", total_refund: 10_000 }] };
    const fixed = { commission_type: "fixed", commission_rate: 50 };
    expect(billCommissionAt(bill("a", "2026-12-05", 10_000, half), END).commission).toBe(100);
    expect(billCommissionAt(bill("a", "2026-12-05", 10_000, { ...fixed, ...half }), END).commission).toBe(50);
    expect(billCommissionAt(bill("a", "2026-12-05", 10_000, { ...fixed, ...all }), END).commission).toBe(0);
  });

  it("counts a bill on the shop's own day, not UTC's", () => {
    // 1 December, 02:00 in Karachi is still 30 November in UTC.
    const b = [bill("a", "2026-11-30", 10_000, { created_at: "2026-11-30T21:00:00.000Z" })];
    const got = commissionForDrafts([slip("nov", "11", true), slip("dec", "12", true)], b, PKT);
    expect([got.get("nov")!.commission, got.get("dec")!.commission]).toEqual([0, 200]);
  });

  it("adds a bill that arrived after its month was paid to the next payslip", () => {
    const bills = [bill("a", "2026-11-05", 10_000), bill("late", "2026-11-20", 5_000), bill("c", "2026-12-05", 10_000)];
    const dec = commissionForDrafts([slip("nov", "11", false, 200), slip("dec", "12", true)], bills, PKT).get("dec")!;
    expect(dec).toMatchObject({ commission: 300, carry: 100, bills: 1, sales: 10_000 });
  });

  it("takes overpaid commission back, never below zero", () => {
    const settled = slip("nov", "11", false, 300);
    expect(commissionForDrafts([settled, slip("dec", "12", true)], [], PKT).get("dec")!.commission).toBe(0);
    const bills = [bill("c", "2026-12-05", 20_000)];
    expect(commissionForDrafts([settled, slip("dec", "12", true)], bills, PKT).get("dec")!.commission).toBe(100);
  });

  it("never pays one bill on two drafts", () => {
    const bills = [bill("a", "2026-11-05", 10_000), bill("b", "2026-12-05", 10_000)];
    const got = commissionForDrafts([slip("dec", "12", true), slip("nov", "11", true)], bills, PKT);
    expect([...got.values()].reduce((s, x) => s + x.commission, 0)).toBe(400);
  });

  it("pays on the terms typed for one bill, and nothing when they are cleared", () => {
    expect(commissionOn(1_999.99, { commission_type: "percent", commission_rate: 5 })).toBe(100);
    expect(commissionOn(0, { commission_type: "fixed", commission_rate: 50 })).toBe(0);
    expect(commissionOn(10_000, commissionTerms("percent", 0))).toBe(0);
  });

  it("cleans terms and words them", () => {
    expect(commissionTerms("percent", 250)).toEqual({ commission_type: "percent", commission_rate: 100 });
    expect(commissionTerms("fixed", 0).commission_type).toBeNull();
    expect(commissionLabel({ commission_type: "percent", commission_rate: "2.50" }, String)).toBe("2.5% of each bill");
  });
});
