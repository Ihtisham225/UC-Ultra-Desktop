import { describe, expect, it } from "vitest";
import { canCorrectLine, entryLocked, lineRef, waitsForPerson, waitsForStore, withChanges, type KhataRequestDto } from "@/lib/khata-requests";

const ask = (x: Partial<KhataRequestDto>): KhataRequestDto => ({
  id: "q", kind: "correction", status: "done", party_id: "p", person: "Ali", line_ref: null, title: "Payment", old_amount: 500, amount: 50, date: "2027-01-02",
  old_date: null, note: null, photo_url: null, answer: null, created_at: "2027-01-03T00:00:00Z", answered_at: null, ...x,
});
const line = (key: string, date: string, balance = 0, x = {}) => ({ key, date, title: key, detail: "", charge: 1, paid: 0, balance, ...x });

describe("a shared khata", () => {
  it("locks everything while they can answer, and only what they saw afterwards", () => {
    const live = [{ party_id: "p", live: true, seen_until: null }], past = [{ party_id: "p", live: false, seen_until: "2027-01-05T00:00:00Z" }];
    expect(entryLocked(live, "p", "2027-02-01T00:00:00Z")).toBe(true);
    expect(entryLocked(live, "other")).toBe(false);
    expect(entryLocked(live, null)).toBe(false);
    expect(entryLocked(past, "p", "2027-01-04T00:00:00Z")).toBe(true);
    expect(entryLocked(past, "p", "2027-01-06T00:00:00Z")).toBe(false);
  });
  it("names a bill by the bill, and lets only hand-made lines be corrected", () => {
    expect(lineRef({ key: "d-1", sale_id: "s" })).toBe("sale:s");
    expect(lineRef({ key: "r-1", sale_id: null })).toBe("r-1");
    expect(canCorrectLine({ key: "d-1", sale_id: "s" })).toBe(false);
    expect(canCorrectLine({ key: "d-1" })).toBe(true);
    expect(canCorrectLine({ key: "c-1" })).toBe(false);
  });
  it("knows whose turn it is", () => {
    expect(waitsForStore(ask({ kind: "payment", status: "waiting" }))).toBe(true);
    expect(waitsForPerson(ask({ status: "waiting" }))).toBe(true);
    expect(waitsForPerson(ask({ status: "rejected" }))).toBe(false);
  });
  it("puts a change under its line and a cancelled line back where it stood", () => {
    const lines = [line("d-3", "2027-01-03", 30), line("d-1", "2027-01-01", 10)];
    const out = withChanges(lines, [ask({ id: "a", line_ref: "d-3" }), ask({ id: "b", line_ref: "d-2", amount: 0 }), ask({ id: "c", line_ref: "d-9", status: "waiting" })]);
    expect(out.map((l) => l.key)).toEqual(["d-3", "gone-d-2", "d-1"]);
    expect(out[0].changes?.[0].id).toBe("a");
    expect(out[1]).toMatchObject({ gone: true, charge: 0, paid: 0, balance: 10 });
  });
});
