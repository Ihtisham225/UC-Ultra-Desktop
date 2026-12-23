import { describe, expect, it } from "vitest";
import { assetEffectsBetween, assetMethod, bookValue, depreciationBetween, disposalGain, monthlyDepreciation, type AssetLike } from "@/lib/assets";

const asset = (o: Partial<AssetLike> = {}): AssetLike =>
  ({ purchase_date: "2026-03-10", cost: 1200, salvage_value: 0, useful_life_months: 0, status: "active", ...o });
const net = (a: AssetLike, from = "2020-01-01", to = "2040-12-31") => {
  const e = assetEffectsBetween([a], from, to);
  return Math.round((e.disposalGain - e.depreciation) * 100) / 100;
};

describe("assets kept as they are", () => {
  it("keep: never touches profit while the shop has it, and stays at cost", () => {
    const a = asset({ method: "keep" });
    expect(net(a)).toBe(0);
    expect(monthlyDepreciation(a)).toBe(0);
    expect(bookValue(a, "2035-01-01")).toBe(1200);
  });
  it("keep: breaking is a loss of the whole price that day", () => {
    const a = asset({ method: "keep", status: "written_off", disposed_at: "2027-05-01", disposal_amount: 0 });
    expect(disposalGain(a)).toBe(-1200);
    expect(net(a, "2027-05-01", "2027-05-01")).toBe(-1200);
    expect(net(a, "2026-01-01", "2027-04-30")).toBe(0);
  });
  it("deduct: the whole price on the day it was bought, and only then", () => {
    const a = asset({ method: "deduct" });
    expect(depreciationBetween(a, "2026-03-10", "2026-03-10")).toBe(1200);
    expect(depreciationBetween(a, "2026-03-11", "2030-01-01")).toBe(0);
    expect(bookValue(a, "2026-04-01")).toBe(0);
  });
  it("deduct: breaking later takes nothing more, even on the day it was bought", () => {
    for (const disposed_at of ["2027-05-01", "2026-03-10"])
      expect(net(asset({ method: "deduct", status: "written_off", disposed_at, disposal_amount: 0 }))).toBe(-1200);
  });
  it("every type costs the shop the same in the end: price less what it fetched", () => {
    for (const method of ["wear", "keep", "deduct"] as const)
      expect(net(asset({ method, useful_life_months: method === "wear" ? 60 : 0, status: "sold", disposed_at: "2028-01-15", disposal_amount: 500 }))).toBeCloseTo(-700, 1);
  });
  it("an asset with no type (older server) still depreciates", () => {
    expect(assetMethod(undefined)).toBe("wear");
    expect(monthlyDepreciation(asset({ useful_life_months: 12 }))).toBe(100);
  });
});
