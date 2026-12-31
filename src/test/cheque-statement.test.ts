import { describe, expect, it } from "vitest";
import {
  buildChequeStatementHtml, chequeCsvRows, chequePeople, chequeStory, chequeTotals, findCheques,
  type ChequeQuery, type ChequeStatementRow,
} from "@/lib/cheque-statement";
import { isReadOnlyAction } from "@/lib/serverWrites";

const pay = (date: string, amount: number, notes: string | null = null) => ({ id: `${date}-${amount}`, date, amount, account_name: "Cash", notes });
const cheque = (o: Partial<ChequeStatementRow>): ChequeStatementRow => ({
  id: o.number ?? "1", number: "1", bank: "HBL", direction: "received", amount: 100, cheque_date: "2026-12-10", status: "pending",
  settled_on: null, account_name: null, party_id: "p1", party: "Ahmed Khan", party_number: 1001, phone: null, payments: [], ...o,
});

const paid = cheque({ number: "PAID", amount: 45000, status: "cleared", settled_on: "2026-12-28", payments: [pay("2026-12-10", 15000), pay("2026-12-18", 20000), pay("2026-12-28", 10000)] });
const part = cheque({ number: "PART", amount: 0.3, payments: [pay("2026-12-11", 0.1)] });
const bank = cheque({ number: "BANK", amount: 50, status: "cleared", settled_on: "2026-11-03", account_name: "Meezan", cheque_date: "2026-11-01" });
const mixed = cheque({ number: "MIX", amount: 50, status: "cleared", settled_on: "2026-10-20", cheque_date: "2026-10-01", payments: [pay("2026-10-10", 20)] });
const bounced = cheque({ number: "BNC", amount: 100, status: "bounced", settled_on: "2026-10-25", cheque_date: "2026-10-02", payments: [pay("2026-10-05", 40)] });
const given = cheque({ number: "GIVEN", direction: "issued", amount: 80, payments: [pay("2026-12-14", 30)] });
const all = [paid, part, bank, mixed, bounced, given];

describe("how one cheque was paid", () => {
  it("counts down to nothing", () => {
    const s = chequeStory(paid);
    expect(s.lines.map((l) => l.left)).toEqual([30000, 10000, 0]);
    expect([s.state, s.stateLabel]).toEqual(["paid", "Paid in full"]);
  });
  it("gives the bank only what the payments left", () => {
    expect(chequeStory(mixed).lines.at(-1)).toMatchObject({ label: "Cleared by the bank", amount: 30, left: 0 });
    expect(chequeStory(bank)).toMatchObject({ paid: 0, bank: 50, stateLabel: "Cleared by the bank" });
  });
  it("shows a bounce as money that never came", () => {
    const s = chequeStory(bounced);
    expect(s.lines.at(-1)).toMatchObject({ amount: null, left: 60 });
    expect(s).toMatchObject({ paid: 40, bounced: 60, left: 0 });
  });
  it("always splits the cheque whole", () => {
    for (const c of all) {
      const s = chequeStory(c);
      expect(s.paid + s.bank + s.bounced + s.left).toBeCloseTo(c.amount, 9);
    }
    expect(chequeStory(part).left).toBe(0.2);
  });
  it("never adds received and given together", () => {
    expect(chequeTotals(all, "issued")).toEqual({ count: 1, amount: 80, paid: 30, bank: 0, bounced: 0, left: 50 });
    expect(chequeTotals(all, "received")).toMatchObject({ count: 5, left: 0.2 });
  });
});

describe("finding cheques", () => {
  const { keyOf } = chequePeople(all);
  const q = (o: Partial<ChequeQuery>) => findCheques(all, keyOf, { person: "", cheque: "", way: "all", state: "all", range: null, ...o }).map((c) => c.number);
  it("goes by the date on the cheque, both ends included", () => {
    expect(q({ range: { from: "2026-10-01", to: "2026-10-02" } })).toEqual(["MIX", "BNC"]);
    expect(q({ range: { from: "2026-10-03", to: "2026-10-31" } })).toEqual([]);
  });
  it("filters by way and by what happened", () => {
    expect(q({ way: "issued" })).toEqual(["GIVEN"]);
    expect(q({ state: "open" })).toEqual(["GIVEN", "PART"]);
    expect(q({ state: "bounced" })).toEqual(["BNC"]);
  });
  it("shows a picked cheque whatever the other filters say", () => {
    expect(q({ cheque: "BNC", way: "issued", state: "paid" })).toEqual(["BNC"]);
  });
  it("joins a typed name to that person only when there is one of them", () => {
    const typed = cheque({ number: "T", party_id: null, party: " ahmed  KHAN " });
    const one = chequePeople([typed, paid]);
    expect(one.keyOf(typed)).toBe("p1");
    expect(one.people).toHaveLength(1);
    expect(one.people[0]).toMatchObject({ name: "Ahmed Khan", party_number: 1001 });
    const two = chequePeople([typed, paid, cheque({ number: "X", party_id: "p2" })]);
    expect(two.keyOf(typed)).toBe("name:ahmed khan");
    expect(two.people).toHaveLength(3);
  });
});

describe("what goes out", () => {
  it("escapes everything typed", () => {
    const html = buildChequeStatementHtml({
      shop: { name: "A & B" }, currency: "PKR", person: null, range: null,
      rows: [cheque({ party: "<script>x</script>", bank: "<i>", payments: [pay("2026-12-11", 10, "<b>note</b>")] })],
    });
    expect(html).not.toMatch(/<script>x|<i>|<b>note/);
    expect(html).toContain("A &amp; B");
  });
  it("gives a cheque with no payments its own CSV row", () => {
    expect(chequeCsvRows([paid, cheque({ number: "NEW" })]).map((r) => r.line?.amount ?? null)).toEqual([15000, 20000, 10000, null]);
  });
  it("is a read, so opening it doesn't start a sync", () => {
    expect(isReadOnlyAction("loadChequeStatementAction")).toBe(true);
  });
});
