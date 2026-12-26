import { describe, expect, it } from "vitest";
import { bookFromRows } from "@/lib/recipe";
import { defaultUsedItems, lineUses, shortItems, usedItemsCost, usedItemsOf } from "@/lib/used-items";

const book = bookFromRows(
  [
    { id: "botox", name: "Botox", unit: "units" }, { id: "gloves", name: "Gloves", unit: "pair" },
    { id: "forehead", name: "Botox forehead", unit: null, recipe_mode: "at_sale", recipe_yield: 1 },
  ],
  [
    { product_id: "forehead", ingredient_id: "botox", quantity: 20, unit: "" },
    { product_id: "forehead", ingredient_id: "gloves", quantity: 1, unit: "" },
  ],
);

describe("what a procedure used", () => {
  it("starts from the procedure's own list", () => {
    expect(defaultUsedItems(book, "forehead")).toEqual([{ product_id: "botox", quantity: 20 }, { product_id: "gloves", quantity: 1 }]);
  });

  it("takes this patient's amounts over the list, for every one billed", () => {
    expect(lineUses(book, "forehead", 2, [{ product_id: "botox", quantity: 24.5 }])).toEqual([{ ingredient_id: "botox", quantity: 49 }]);
    expect(lineUses(book, "forehead", 2, null)).toEqual([{ ingredient_id: "botox", quantity: 40 }, { ingredient_id: "gloves", quantity: 2 }]);
  });

  it("an empty list means nothing was used, not 'use the usual'", () => {
    expect(usedItemsOf([])).toEqual([]);
    expect(lineUses(book, "forehead", 1, [])).toEqual([]);
    expect(usedItemsOf(null)).toBeNull();
  });

  it("leaves an ordinary product to move its own stock", () => {
    expect(lineUses(book, "botox", 5, null)).toBeNull();
  });

  it("cleans what was stored or sent, json text included", () => {
    expect(usedItemsOf('[{"product_id":"a","quantity":"2"},{"product_id":"a","quantity":1},{"product_id":"b","quantity":0}]'))
      .toEqual([{ product_id: "a", quantity: 3 }]);
    expect(usedItemsOf("not json")).toBeNull();
  });

  it("costs one from what each item cost, and says when it can't", () => {
    const costs = new Map([["botox", 300]]);
    expect(usedItemsCost([{ product_id: "botox", quantity: 22 }, { product_id: "gloves", quantity: 1 }], costs)).toEqual({ cost: 6600, known: true });
    expect(usedItemsCost([{ product_id: "gloves", quantity: 1 }], costs).known).toBe(false);
    expect(usedItemsCost([], costs)).toEqual({ cost: 0, known: true });
  });

  it("counts the same item over the whole bill before calling it short", () => {
    const uses = [{ ingredient_id: "botox", quantity: 20 }, { ingredient_id: "botox", quantity: 15 }];
    expect(shortItems(uses, () => 33.5)).toEqual([{ product_id: "botox", need: 35, have: 33.5 }]);
    expect(shortItems(uses, () => 35)).toEqual([]);
  });
});
