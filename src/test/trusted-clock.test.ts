import { describe, expect, it } from "vitest";
import { CLOCK_TAMPER_MS, OFFLINE_GRACE_DAYS, noteServerTime, planAccess, trustedTime, type ClockStore } from "@/lib/trustedClock";

const DAY = 86_400_000;
function memory(latest?: number): ClockStore & { v: { latest: number } | null } {
  const m = { v: latest === undefined ? null : { latest } } as ClockStore & { v: { latest: number } | null };
  m.get = () => m.v;
  m.set = (x) => { m.v = x; };
  return m;
}
const T0 = Date.parse("2026-12-08T09:00:00Z");
const shop = (until: number | null, is_pro = true) => ({ is_pro, pro_until: until === null ? null : new Date(until).toISOString() });

describe("trusted clock", () => {
  it("uses the local clock when it is ahead of anything trusted, and remembers it", () => {
    const s = memory(T0);
    expect(trustedTime(T0 + 5 * 60_000, s)).toEqual({ now: T0 + 5 * 60_000, tampered: false });
    expect(s.v?.latest).toBe(T0 + 5 * 60_000);
  });

  it("never goes back: a clock wound back a little reads as the newest trusted time", () => {
    const s = memory(T0);
    expect(trustedTime(T0 - DAY, s)).toEqual({ now: T0, tampered: false });
  });

  it("a clock wound back further than the tamper limit locks", () => {
    const s = memory(T0);
    expect(trustedTime(T0 - CLOCK_TAMPER_MS - 1, s).tampered).toBe(true);
  });

  it("the server's time wins, even over a fast clock seen earlier", () => {
    const s = memory(T0 + 12 * 3600_000); // a PC that ran 12h fast
    noteServerTime(new Date(T0).toISOString(), s);
    expect(s.v?.latest).toBe(T0);
    expect(trustedTime(T0, s).tampered).toBe(false);
  });

  it("ignores junk server times", () => {
    const s = memory(T0);
    noteServerTime("not a date", s);
    noteServerTime(undefined, s);
    expect(s.v?.latest).toBe(T0);
  });
});

describe("planAccess", () => {
  const at = (now: number) => ({ now, tampered: false });
  it("open before the end, with days left", () => {
    expect(planAccess(shop(T0 + 3 * DAY), at(T0))).toMatchObject({ active: true, daysLeft: 3, inGrace: false });
  });
  it("keeps working offline for the grace period after the end", () => {
    expect(planAccess(shop(T0), at(T0 + (OFFLINE_GRACE_DAYS - 1) * DAY))).toMatchObject({ active: true, inGrace: true });
    expect(planAccess(shop(T0), at(T0 + OFFLINE_GRACE_DAYS * DAY + 1))).toMatchObject({ active: false });
  });
  it("the server saying not pro closes it at once (no grace)", () => {
    expect(planAccess(shop(T0 + DAY, false), at(T0)).active).toBe(false);
  });
  it("a tampered clock closes it", () => {
    expect(planAccess(shop(T0 + 30 * DAY), { now: T0, tampered: true })).toMatchObject({ active: false, tampered: true });
  });
  it("winding the clock back cannot reopen an ended plan", () => {
    const s = memory(T0 + 10 * DAY); // last seen 10 days after the plan ended
    expect(planAccess(shop(T0), trustedTime(T0 - DAY, s)).active).toBe(false);
  });
});
