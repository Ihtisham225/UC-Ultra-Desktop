import { describe, expect, it } from "vitest";
import { MODULES, MODULE_GROUP, MODULE_LABEL, moduleApplies, defaultPermissionsFor, ALL_PERMISSIONS } from "@/lib/permissions";
import { moduleForPath } from "@/lib/route-permissions";

describe("every page has its own permission row", () => {
  it("names and groups every module", () => {
    for (const m of MODULES) {
      expect(MODULE_LABEL[m]).toBeTruthy();
      expect(MODULE_GROUP[m]).toBeTruthy();
    }
  });

  it("guards each page by its own module, longest path first", () => {
    expect(moduleForPath("/payroll")).toBe("payroll");
    expect(moduleForPath("/payroll/payslips/abc")).toBe("payroll");
    expect(moduleForPath("/purchase-orders")).toBe("purchase_orders");
    expect(moduleForPath("/delivery-orders")).toBe("delivery_orders");
    expect(moduleForPath("/purchases")).toBe("purchases");
    expect(moduleForPath("/returns/new")).toBe("returns");
    expect(moduleForPath("/oil-changes")).toBe("vehicles");
    expect(moduleForPath("/reports")).toBe("reports");
    expect(moduleForPath("/dashboard")).toBeNull();
    expect(moduleForPath("/settings")).toBeNull();
    // A path that merely starts with the same letters is not that page.
    expect(moduleForPath("/purchasesX")).toBeNull();
    for (const [, m] of [["/x", moduleForPath("/write-offs")]]) expect(MODULES).toContain(m);
  });

  it("lists only the rows a store can use", () => {
    expect(moduleApplies("vehicles", {})).toBe(false);
    expect(moduleApplies("vehicles", { oil: true })).toBe(true);
    expect(moduleApplies("production", { cafe: true })).toBe(true);
    expect(moduleApplies("pos", { craft: true })).toBe(false);
    expect(moduleApplies("job_work", { craft: true })).toBe(true);
    expect(moduleApplies("daybook", { craft: true })).toBe(true);
    expect(moduleApplies("payroll", {})).toBe(true);
  });

  it("gives staff with no role what their membership always allowed", () => {
    expect(defaultPermissionsFor("manager")).toEqual(ALL_PERMISSIONS);
    const cashier = defaultPermissionsFor("cashier");
    expect(cashier).toContain("pos:create");
    expect(cashier).toContain("online_orders:edit");
    expect(cashier).not.toContain("payroll:view");
    expect(cashier).not.toContain("purchases:view");
  });
});
