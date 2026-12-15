import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { LOCKABLE_REPORTS, POS_MARGIN_LOCK, needsStoreCode, normalizeStoreLocks } from "@/lib/store-locks";

describe("store locks", () => {
  it("keeps only known locks, once each", () => {
    expect(normalizeStoreLocks(["report.pnl", "report.pnl", "nonsense", 4, POS_MARGIN_LOCK]).sort()).toEqual([POS_MARGIN_LOCK, "report.pnl"].sort());
    expect(normalizeStoreLocks(null)).toEqual([]);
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
