import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { BALANCE_SHEET_LOCK, BILL_PROFIT_LOCK, LOCKABLE_REPORTS, POS_MARGIN_LOCK, locksFromSwitches, namedLocks, needsStoreCode, normalizeStoreLocks } from "@/lib/store-locks";

describe("store locks", () => {
  it("keeps only known locks, once each", () => {
    expect(normalizeStoreLocks(["report.pnl", "report.pnl", "nonsense", 4, POS_MARGIN_LOCK]).sort()).toEqual([POS_MARGIN_LOCK, BILL_PROFIT_LOCK, "report.pnl", BALANCE_SHEET_LOCK].sort());
    expect(normalizeStoreLocks(null)).toEqual([]);
  });
  it("a margin lock saved before bill profit had its own switch still hides bill profit", () => {
    expect(normalizeStoreLocks([POS_MARGIN_LOCK])).toContain(BILL_PROFIT_LOCK);
  });
  it("bill profit and the margin lock separately, and stay so when read back", () => {
    for (const on of [[], [POS_MARGIN_LOCK], [BILL_PROFIT_LOCK], [POS_MARGIN_LOCK, BILL_PROFIT_LOCK]]) {
      const stored = locksFromSwitches(on);
      expect(namedLocks(normalizeStoreLocks(stored)).sort()).toEqual([...on].sort());
      expect(normalizeStoreLocks(stored)).toEqual(stored);
    }
  });
  it("the balance sheet can't show the total of a report that is locked", () => {
    for (const k of ["report.accounts", "report.inventory", "report.assets", "report.ledger", "report.cheques", "report.pnl"]) {
      expect(normalizeStoreLocks([k])).toContain(BALANCE_SHEET_LOCK);
    }
    expect(normalizeStoreLocks(["report.flow"])).not.toContain(BALANCE_SHEET_LOCK);
  });
  it("shared figures are refused only when every report showing them is locked", () => {
    expect(needsStoreCode(["report.areas"], ["report.areas", "report.recovery"])).toBe(false);
    expect(needsStoreCode(["report.areas", "report.recovery"], ["report.areas", "report.recovery"])).toBe(true);
    expect(needsStoreCode(["report.pnl"], "report.pnl")).toBe(true);
  });
  it("every report tab can be locked, and its lock matches the tab", () => {
    const known = new Set(LOCKABLE_REPORTS.map((r) => r.key as string));
    for (const file of ["src/pages/Reports.tsx", "src/components/CraftReports.tsx"]) {
      const src = readFileSync(file, "utf8");
      const tabs = [...src.matchAll(/<TabsContent value="([\w-]+)"[^>]*>\s*(?:<StoreLock lock="([\w.-]+)">)?/g)];
      expect(tabs.length).toBeGreaterThan(5);
      for (const [, tab, lock] of tabs) {
        expect(lock, `${file}: ${tab}`).toBe(`report.${tab}`);
        expect(known.has(lock), lock).toBe(true);
      }
    }
  });
});
