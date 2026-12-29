import { describe, expect, it } from "vitest";
import { hospitalSeries, type HospitalDay } from "@/lib/hospital-analytics";

const day = (d: string, x: Partial<HospitalDay> = {}): HospitalDay =>
  ({ day: d, earned: 0, kept: 0, spent: 0, patients: 0, discharges: 0, ...x });

describe("hospitalSeries", () => {
  it("draws every day of the range, the empty ones as zero", () => {
    const s = hospitalSeries([day("2026-12-02", { earned: 100, kept: 60, patients: 2 })], "2026-12-01", "2026-12-03");
    expect(s.map((r) => r.day)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(s.map((r) => r.earned)).toEqual([0, 100, 0]);
    expect(s.map((r) => r.kept)).toEqual([0, 60, 0]);
    expect(s[1].label).toBe("Dec 2");
  });

  it("adds a long range up by month without losing anything", () => {
    const daily = [day("2026-01-31", { earned: 10.1 }), day("2026-02-01", { earned: 20.2, spent: 5 }), day("2026-02-28", { earned: 0.7, discharges: 3 })];
    const s = hospitalSeries(daily, "2026-01-15", "2026-12-29");
    expect(s).toHaveLength(12);
    expect(s[0]).toMatchObject({ label: "Jan 2026", earned: 10.1 });
    expect(s[1]).toMatchObject({ label: "Feb 2026", earned: 20.9, spent: 5, discharges: 3 });
  });

  it("keeps a figure the role can't see as null, never zero", () => {
    const s = hospitalSeries([day("2026-12-01", { earned: 5, kept: null, spent: null })], "2026-12-01", "2026-12-02");
    expect(s.every((r) => r.kept === null && r.spent === null)).toBe(true);
    expect(s[1].earned).toBe(0);
  });

  it("is one point for a single day", () => {
    expect(hospitalSeries([], "2026-12-29", "2026-12-29")).toHaveLength(1);
  });
});
