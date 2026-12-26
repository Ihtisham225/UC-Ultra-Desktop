import { describe, expect, it } from "vitest";
import { bedKey, placeText, stayDay } from "@/lib/admissions";
import { hospitalServicesOf } from "@/lib/hospital-services";
import { dueWords, sessionsBought, sessionsLeft } from "@/lib/packages";
import { onListOf, queueState, waitedWords, waitingFor } from "@/lib/visits";

const pack = (x = {}) => ({ sessions_each: 6, quantity: 1, returned: 0, done: 0, cancelled: false, ...x });

describe("session packages", () => {
  it("counts down what was paid for, less what came back", () => {
    expect(sessionsLeft(pack({ done: 2 }))).toBe(4);
    expect(sessionsBought(pack({ quantity: 2, returned: 1 }))).toBe(6);
    expect(sessionsLeft(pack({ returned: 1, done: 2 }))).toBe(0);
    expect(sessionsLeft(pack({ cancelled: true }))).toBe(0);
  });

  it("says when the next one is due", () => {
    expect(dueWords(null, "2026-12-26")).toBeNull();
    expect(dueWords("2026-12-26", "2026-12-26")).toEqual({ text: "Due today", late: false });
    expect(dueWords("2026-12-25", "2026-12-26")).toEqual({ text: "Due 1 day ago", late: true });
    expect(dueWords("2027-01-02", "2026-12-26")).toEqual({ text: "In 7 days", late: false });
  });
});

describe("a stay in the hospital", () => {
  it("knows one bed however it was typed", () => {
    expect(bedKey("Ward A", "5")).toBe(bedKey(" ward  a ", "Bed 5"));
    expect(bedKey("Ward A", "5")).not.toBe(bedKey("Ward B", "5"));
    expect(bedKey("Ward A", null)).toBe("");
    expect(placeText({ ward: "Ward A", bed: "5" })).toBe("Ward A · Bed 5");
  });

  it("calls the day of admission day 1", () => {
    expect(stayDay("2026-12-26T23:50:00", "2026-12-26T23:59:00")).toBe(1);
    expect(stayDay("2026-12-26T23:50:00", "2026-12-27T00:10:00")).toBe(2);
  });

  it("is recorded only when asked for, and only where patients are admitted", () => {
    expect(hospitalServicesOf({ admissions: true }).admission_records).toBe(false);
    expect(hospitalServicesOf({ admissions: false, admission_records: true }).admission_records).toBe(false);
    expect(hospitalServicesOf({ admissions: true, admission_records: true }).admission_records).toBe(true);
  });
});

describe("the waiting list", () => {
  const v = (id: string, doctor_id: string | null, at: string, x = {}) =>
    ({ id, doctor_id, created_at: `2026-12-26T${at}:00.000Z`, called_at: null, seen_at: null, ...x });
  const rows = [
    v("late", "a", "10:30"), v("free", null, "10:10"), v("other", "b", "10:00"), v("first", "a", "10:05"),
    v("in", "a", "09:00", { called_at: "x" }), v("done", "a", "09:00", { called_at: "x", seen_at: "x" }),
  ];

  it("gives a doctor their own and the unassigned, longest waiting first", () => {
    expect(waitingFor(rows, "a").map((r) => r.id)).toEqual(["first", "free", "late"]);
    expect(waitingFor(rows, null).map((r) => r.id)).toEqual(["other", "first", "free", "late"]);
    expect(onListOf({ doctor_id: "b" }, "a")).toBe(false);
  });

  it("moves from waiting to in to seen", () => {
    expect(rows.slice(3).map(queueState)).toEqual(["waiting", "in", "seen"]);
  });

  it("says how long in words", () => {
    const from = "2026-12-26T10:00:00.000Z", at = (m: number) => Date.parse(from) + m * 60_000;
    expect([0, 12, 60, 65].map((m) => waitedWords(from, at(m)))).toEqual(["just now", "12 min", "1 h", "1 h 5 min"]);
  });
});
