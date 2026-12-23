import { afterEach, describe, it, expect } from "vitest";
import { ALL_DATES, defaultRangeOf, setDefaultRange, startRange } from "@/lib/default-range";

const now = new Date(2026, 11, 15, 9, 30);
const own = { from: "2026-12-15", to: "2026-12-15" };

describe("startRange", () => {
  afterEach(() => setDefaultRange(null));

  it("keeps each page's own dates until the shop chooses", () => {
    expect(startRange(own, now)).toEqual(own);
    expect(startRange(ALL_DATES, now)).toEqual({ from: "", to: "" });
  });

  it("this month is the 1st to today, on every page", () => {
    setDefaultRange("month");
    expect(startRange(own, now)).toEqual({ from: "2026-12-01", to: "2026-12-15" });
    expect(startRange(ALL_DATES, now)).toEqual({ from: "2026-12-01", to: "2026-12-15" });
  });

  it("on the 1st, this month is that one day", () => {
    setDefaultRange("month");
    expect(startRange(own, new Date(2027, 0, 1, 0, 5))).toEqual({ from: "2027-01-01", to: "2027-01-01" });
  });

  it("the other choices", () => {
    setDefaultRange("today"); expect(startRange(ALL_DATES, now)).toEqual(own);
    setDefaultRange("7d"); expect(startRange(own, now)).toEqual({ from: "2026-12-09", to: "2026-12-15" });
    setDefaultRange("30d"); expect(startRange(own, now)).toEqual({ from: "2026-11-16", to: "2026-12-15" });
    setDefaultRange("year"); expect(startRange(own, now)).toEqual({ from: "2026-01-01", to: "2026-12-15" });
  });

  it("an unknown value is no choice", () => {
    expect(defaultRangeOf("own")).toBeNull();
    setDefaultRange("fortnight");
    expect(startRange(own, now)).toEqual(own);
  });
});
