import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { hospitalRecords, isHospitalRecordKind, RECORD_LOCK, RECORD_ROW_CAP, type DischargeRecord, type SalaryRecord } from "@/lib/hospital-records";
import { LOCKABLE_REPORTS, reportsFor } from "@/lib/store-locks";

const discharge = (over: Partial<DischargeRecord>): DischargeRecord => ({
  id: "d", number: null, date: "2026-12-01", mr_no: null, cath_id: null, patient: "P", procedures: "", items: 0, tests: 0,
  fee: 0, included_goods: 0, added_goods: 0, tests_cost: 0, doctor: 0, hospital: 0, staff: 0, other: 0, staff_names: "",
  net: 0, payment: "Paid", notes: null, ...over,
});
const figure = (figures: { label: string; value: number }[], label: string) => figures.find((f) => f.label === label)?.value;

describe("hospital records", () => {
  it("the discharge figures add up: fees less goods, tests and charges is the net", () => {
    const { figures } = hospitalRecords("discharges", [
      discharge({ fee: 25000, included_goods: 1000, added_goods: 2000, doctor: 5000, hospital: 1000, staff: 1500, net: 14500 }),
      discharge({ added_goods: 93000, net: -93000 }),
    ]);
    const f = (l: string) => figure(figures, l)!;
    expect(f("Procedure fees") - f("Goods, at cost") - f("Tests and charges")).toBe(f("Net (loss)"));
    expect(f("Net (loss)")).toBe(-78500);
  });
  it("only a paid slip counts as paid, and a draft is in neither sum", () => {
    const slip = (status: SalaryRecord["status"], net: number): SalaryRecord => ({
      id: status, employee: "E", period_start: "2026-12-01", period_end: "2026-12-31", basic: net, additions: 0, deductions: 0, advance: 0, net, status, paid_on: null,
    });
    const { figures } = hospitalRecords("salaries", [slip("paid", 100), slip("finalized", 40), slip("draft", 7)]);
    expect([figure(figures, "Paid"), figure(figures, "Waiting to be paid"), figure(figures, "Still drafts")]).toEqual([100, 40, 1]);
  });
  it("a long list is cut, but its figures still cover every row", () => {
    const rows = Array.from({ length: RECORD_ROW_CAP + 5 }, (_, i) => ({ id: String(i), date: "2026-12-01", number: null, mr_no: null, patient: "P", procedure: "X", fee: 2 }));
    const out = hospitalRecords("performed", rows);
    expect(out.rows.length).toBe(RECORD_ROW_CAP);
    expect(out.count).toBe(rows.length);
    expect(figure(out.figures, "Total fees")).toBe(rows.length * 2);
  });
  it("refuses a report that doesn't exist", () => {
    expect(isHospitalRecordKind("discharges")).toBe(true);
    for (const k of ["tickets", "toString", "__proto__", null]) expect(isHospitalRecordKind(k)).toBe(false);
  });
});

describe("the hospital's report locks", () => {
  const offered = new Set(reportsFor(false, true, true).map((r) => r.key));
  it("every tab sits behind a lock the owner can set for a hospital", () => {
    const src = readFileSync("src/components/HospitalReportsScreen.tsx", "utf8");
    const tabs = [...src.matchAll(/<TabsContent value="([\w-]+)"[^>]*>\s*(?:<StoreLock lock="([\w.-]+)">)?/g)];
    expect(tabs.length).toBeGreaterThan(10);
    for (const [, tab, lock] of tabs) expect(offered.has(lock), `${tab}: ${lock}`).toBe(true);
    for (const lock of Object.values(RECORD_LOCK)) expect(offered.has(lock), lock).toBe(true);
  });
  it("a shop isn't offered the hospital's own reports", () => {
    const only = LOCKABLE_REPORTS.filter((r) => r.hospital === "only").map((r) => r.key);
    for (const craft of [true, false]) expect(reportsFor(craft, true).some((r) => only.includes(r.key))).toBe(false);
  });
});
