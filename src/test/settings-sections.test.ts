import { describe, it, expect } from "vitest";
import {
  featureFor,
  firstVisible,
  receiptSectionFor,
  settingsTabFor,
  shopSectionFor,
} from "@/lib/settings-sections";

const hospital = { store_type: "hospital" };
const shop = { store_type: "other" };
const craft = { store_type: "handicraft" };

describe("settings sections by store type", () => {
  it("gives a hospital UHMS's own settings and not the shop's", () => {
    // What it keeps.
    for (const tab of ["profile", "shop", "receipt", "notifications", "appearance", "security", "shortcuts", "data", "danger"] as const) {
      expect(settingsTabFor(hospital, tab), tab).toBe(true);
    }
    // A hospital raises a case sheet, not a bill, and stocks nothing on
    // someone else's money.
    expect(settingsTabFor(hospital, "investors")).toBe(false);
    expect(settingsTabFor(hospital, "processes")).toBe(false);
  });

  it("swaps the shop's order numbers for the hospital's registers", () => {
    expect(shopSectionFor(hospital, "registers")).toBe(true);
    expect(shopSectionFor(hospital, "numbering")).toBe(false);
    expect(shopSectionFor(hospital, "fields")).toBe(false);
    // ⚠️ The other half of the rule, and the one easiest to forget: a shop
    // must never be offered a cath register.
    expect(shopSectionFor(shop, "registers")).toBe(false);
    expect(shopSectionFor(shop, "numbering")).toBe(true);
  });

  it("gives a hospital Print instead of the slip layouts", () => {
    expect(receiptSectionFor(hospital, "notes")).toBe(true);
    expect(receiptSectionFor(hospital, "all")).toBe(true);
    expect(receiptSectionFor(hospital, "sale")).toBe(false);
    expect(receiptSectionFor(hospital, "return")).toBe(false);
    // And the footer notes are the hospital's own papers.
    expect(receiptSectionFor(shop, "notes")).toBe(false);
    expect(receiptSectionFor(shop, "sale")).toBe(true);
  });

  it("shows a hospital only the switches that mean something to it", () => {
    for (const k of ["negative_stock", "attendance", "lots", "capitals"] as const) {
      expect(featureFor(hospital, k), k).toBe(true);
    }
    for (const k of ["cheques", "daybook", "salesmen", "markup", "discounts", "product_look", "pos_cost"] as const) {
      expect(featureFor(hospital, k), k).toBe(false);
    }
  });

  it("takes nothing away from a shop", () => {
    for (const k of ["negative_stock", "attendance", "lots", "cheques", "daybook", "salesmen", "markup", "discounts", "product_look", "capitals", "pos_cost"] as const) {
      expect(featureFor(shop, k), k).toBe(true);
    }
    // ⚠️ Attendance and lots are NOT hospital-only: a cafe wants a roster and
    // a pharmacy tracks expiry for the same reason a ward does.
    expect(featureFor(craft, "attendance")).toBe(true);
    expect(featureFor(craft, "lots")).toBe(true);
  });

  it("keeps Processing work to the workshop", () => {
    expect(settingsTabFor(craft, "processes")).toBe(true);
    expect(settingsTabFor(shop, "processes")).toBe(false);
  });

  it("treats a shop with no store type as an ordinary shop", () => {
    expect(settingsTabFor(null, "investors")).toBe(true);
    expect(shopSectionFor(undefined, "registers")).toBe(false);
    expect(featureFor({ store_type: null }, "salesmen")).toBe(true);
  });

  it("lands on a section the store type still has", () => {
    const all = ["details", "business", "features", "numbering", "registers", "fields", "menu"] as const;
    expect(firstVisible(all, (s) => shopSectionFor(hospital, s), "details")).toBe("details");
    // Someone last on a section that has gone must land somewhere real.
    expect(firstVisible(["numbering", "registers", "menu"] as const, (s) => shopSectionFor(hospital, s), "details")).toBe("registers");
    expect(firstVisible(["notes", "sale"] as const, (s) => receiptSectionFor(shop, s), "all")).toBe("sale");
    // Nothing visible at all still returns something nameable.
    expect(firstVisible(["notes"] as const, (s) => receiptSectionFor(shop, s), "all")).toBe("all");
  });
});
