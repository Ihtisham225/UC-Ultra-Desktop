import { describe, expect, it } from "vitest";
import { givenPerLine, openQuantity, orderBillNumber, orderNumbersOf, orderState, suggestQuantity, vitalsOf } from "@/lib/visits";
import { buildOrderSlipHtml, buildPrescriptionHtml } from "@/lib/visit-print";

const line = (id: string, product_id: string | null, quantity: number) => ({ id, product_id, variant_id: null, quantity });

describe("a doctor's order", () => {
  it("numbers its bills 1045, 1045-2, 1045-3", () => {
    expect([1, 2, 3].map((n) => orderBillNumber("1045", n))).toEqual(["1045", "1045-2", "1045-3"]);
  });

  it("is found by its own number, a later bill's, or without the store's prefix", () => {
    expect(orderNumbersOf("#1045")).toEqual(["1045"]);
    expect(orderNumbersOf("1045-2")).toEqual(["1045-2", "1045"]);
    // INV-12 looks like a second bill of "INV": what was typed has to come first.
    expect(orderNumbersOf("INV-12", "INV-")[0]).toBe("INV-12");
    expect(orderNumbersOf("12", "INV-")).toEqual(["12", "INV-12"]);
    expect(orderNumbersOf("  ")).toEqual([]);
  });

  it("works out what was given from the bills, filling the same item ordered twice in order", () => {
    const g = givenPerLine([line("a", "p", 5), line("b", "p", 5), line("c", null, 1)], [{ product_id: "p", variant_id: null, quantity: 7 }]);
    expect([g.get("a"), g.get("b"), g.get("c")]).toEqual([5, 2, 0]);
  });

  it("keeps the rest open, and never waits for what is bought outside", () => {
    expect(openQuantity({ product_id: "p", quantity: 14, given: 10 })).toBe(4);
    expect(openQuantity({ product_id: null, quantity: 1, given: 0 })).toBe(0);
    const own = { product_id: "p", quantity: 14 };
    expect(orderState("open", [{ ...own, given: 0 }])).toBe("not_billed");
    expect(orderState("open", [{ ...own, given: 10 }])).toBe("part");
    expect(orderState("open", [{ ...own, given: 14 }, { product_id: null, quantity: 1, given: 0 }])).toBe("billed");
    expect(orderState("open", [{ product_id: null, quantity: 1, given: 0 }])).toBe("nothing");
    expect(orderState("cancelled", [{ ...own, given: 0 }])).toBe("cancelled");
  });

  it("counts tablets from the dose, and stays quiet when it can't", () => {
    expect(suggestQuantity("1+0+1", 7)).toBe(14);
    expect(suggestQuantity("½+0+½", 5)).toBe(5);
    expect(suggestQuantity("apply at night", 5)).toBeNull();
    expect(suggestQuantity("1+1", null)).toBeNull();
  });

  it("keeps only the readings it knows", () => {
    expect(vitalsOf({ bp: " 120/80 ", junk: "x" })).toEqual({ bp: "120/80" });
    expect(vitalsOf({ bp: "" })).toBeNull();
  });
});

describe("what the patient is handed", () => {
  const patient = { id: "p", name: "<b>Sara</b>", phone: null, age: "30", gender: "Female", mr_no: "MR-1", guardian_name: null, notes: "PRIVATE" };
  const items = [{ id: "i", kind: "medicine" as const, product_id: null, variant_id: null, name: "Zithro", dose: null, days: null, instructions: null, quantity: 1, unit: null, given: 0 }];
  it("shows the number, escapes names, and never the register's private note", () => {
    const html = buildOrderSlipHtml({ number: "1045", created_at: "2026-12-26T10:00:00Z", doctor_name: null, items, patient }, { name: "Clinic", phone: null });
    expect(html).toContain("1045");
    expect(html).not.toContain("<b>Sara</b>");
    expect(html).not.toContain("PRIVATE");
  });
  it("never prints the doctor's own notes on a prescription", () => {
    const visit = { id: "v", number: "1045", status: "open", state: "nothing", created_at: "2026-12-26T10:00:00Z", updated_at: "", patient, doctor_id: null, doctor_name: "Dr A", complaint: null, vitals: null, diagnosis: "Flu", notes: "SECRETNOTE", advice: null, follow_up: null, items, bills: [] };
    const html = buildPrescriptionHtml(visit as never, { name: "Clinic" } as never);
    expect(html).toContain("Zithro");
    expect(html).not.toContain("SECRETNOTE");
    expect(html).not.toContain("PRIVATE");
  });
});
