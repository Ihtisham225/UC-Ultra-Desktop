import { describe, expect, it } from "vitest";
import {
  blankWholesale, clothKindFor, clothPricesToSave, clothSettingsOf, draftOf, newClothLine, parseDetail, pieceColumns,
  pieceNote, pieceTotals, slipUnit, suitPriceOf, typeWholesale, variantSuitPriceOf,
} from "@/lib/cloth";
import { orderTypeSettings, tillOrderTypes, RETAIL_TILL, WHOLESALE_TILL } from "@/lib/order-types";
import { COUNTED_IN_PROFIT, splitByProfit } from "@/lib/expense-profit";
import { computePnl, pnlStatement } from "@/lib/pnl";
import { soldAs } from "@/lib/sale-units";

const s = clothSettingsOf(null);
const shop = { store_type: "cloth", cloth_settings: null };
const only = (key: string) => ({ ...shop, order_types: [WHOLESALE_TILL, RETAIL_TILL].map((k) => ({ key: k, label: k, enabled: k === key })) });

describe("detail → metres and taan", () => {
  // The client's own handwritten bill: 39 taan, 506,680.
  it.each([["14x20", 14, 280], ["18×2", 2, 36], ["20*2", 2, 40], ["20x5", 5, 100], ["16X2", 2, 32], ["27x4", 4, 108]])(
    "%s", (text, taan, metres) => {
      const p = parseDetail(text as string, taan as number)!;
      expect(p.meters).toBe(metres);
      expect(p.pieces).toBe(taan);
    });
  it("adds several sizes up", () => {
    expect(parseDetail("8x20 + 2x16")!.meters).toBe(192);
  });
  it("leaves words alone", () => {
    expect(parseDetail("lot 26-5999")).toBeNull();
    expect(parseDetail("")).toBeNull();
  });
});

describe("the wholesale boxes", () => {
  it("fills the metres from the detail, and keeps metres typed by hand", () => {
    let d = typeWholesale(blankWholesale, "pieces", "15");
    d = typeWholesale(d, "detail", "15x20");
    expect(Number(d.meters)).toBe(300);
    d = typeWholesale(d, "meters", "298");
    d = typeWholesale(d, "detail", "15x20 less 2");
    expect(Number(d.meters)).toBe(298);
    expect(pieceColumns({ cloth: "wholesale", piece: d })).toMatchObject({ pieces: 15 });
  });
  it("reopens a saved line as it was", () => {
    const d = draftOf({ pieces: 15, detail: "15x20", quantity: 300 });
    expect(d).toMatchObject({ pieces: "15", detail: "15x20", meters: "300" });
    expect(Number(typeWholesale(d, "detail", "15x21").meters)).toBe(315);
  });
});

describe("the suit", () => {
  const p = { price: 650, suit_price: 4000, suit_meters: 4 };
  it("is billed as one suit and leaves four metres of stock", () => {
    const l = newClothLine("retail", p, null, s);
    expect(l.unit_factor).toBe(4);
    expect(l.unit_price).toBe(4000);
    const sold = soldAs({ quantity: 4, unit_price: 1000, line_total: 4000, unit_label: l.unit_label, unit_factor: l.unit_factor });
    expect(sold).toMatchObject({ quantity: 1, unitPrice: 4000, unit: "Suit" });
  });
  it("falls back to the metre price, and a variant moves it in proportion", () => {
    expect(suitPriceOf({ price: 650 }, s)).toBe(2600);
    expect(variantSuitPriceOf(p, 1300, s)).toBe(8000);
  });
  it("only cloth is sold by the taan and the suit", () => {
    expect(clothKindFor(shop, RETAIL_TILL, { unit: "meter" })).toBe("retail");
    expect(clothKindFor(shop, WHOLESALE_TILL, { unit: "Mtrs" })).toBe("wholesale");
    expect(clothKindFor(shop, RETAIL_TILL, { unit: "pcs" })).toBeNull();
    expect(clothKindFor({ store_type: "other" }, RETAIL_TILL, { unit: "meter" })).toBeNull();
  });
  it("a suits-only shop never types a metre price", () => {
    expect(clothPricesToSave(only(RETAIL_TILL), { price: 0, suit_price: 4000, unit: "meter" })).toEqual({ suit_price: 4000, suit_meters: null, suit_pricing: "manual", suit_percent: null, price: 1000 });
    expect(clothPricesToSave(shop, { price: 650, suit_price: 4000, unit: "meter" })).toEqual({ suit_price: 4000, suit_meters: null, suit_pricing: "manual", suit_percent: null });
    expect(clothPricesToSave({ store_type: "other" }, { price: 5, suit_price: 1 })).toEqual({});
  });
});

describe("the tills", () => {
  it("both are on, only at a cloth shop, and one always stays", () => {
    expect(tillOrderTypes(shop).map((t) => t.key).sort()).toEqual([RETAIL_TILL, WHOLESALE_TILL]);
    expect(orderTypeSettings({ store_type: "other" }).some((t) => t.key === WHOLESALE_TILL)).toBe(false);
    expect(tillOrderTypes({ ...shop, order_types: [WHOLESALE_TILL, RETAIL_TILL].map((k) => ({ key: k, label: k, enabled: false })) })).toHaveLength(1);
  });
});

describe("what prints", () => {
  it("names the taan and the detail, and totals them", () => {
    expect(pieceNote({ pieces: 14, detail: "14×20" }, s)).toContain("14 Taan");
    expect(pieceNote({ pieces: 14, detail: "14×20" }, clothSettingsOf({ print_pieces: false, print_detail: false }))).toBe("");
    expect(pieceTotals([{ pieces: 14, quantity: 280 }, { pieces: 2, quantity: 36 }], s)).toMatchObject({ pieces: "16 Taan" });
  });
});

describe("expenses kept out of profit", () => {
  const rows = [{ amount: 100, category_id: "rent" }, { amount: "40", category_id: "home" }, { amount: 5, category_id: null }];
  const cats = [{ id: "rent", in_profit_loss: true }, { id: "home", in_profit_loss: false }];
  it("splits them, and an expense with no category always counts", () => {
    const r = splitByProfit(rows, cats);
    expect(r.counted).toHaveLength(2);
    expect(r.leftOut).toBe(40);
    expect(COUNTED_IN_PROFIT.OR).toContainEqual({ categoryId: null });
  });
  it("are shown under the statement, never subtracted", () => {
    const p = computePnl({ sales: [{ subtotal: 1000, tax: 0, total: 1000, items: [] }], returns: [], purchaseItems: [], expenses: 105, expensesLeftOut: 40 });
    expect(p.netProfit).toBe(895);
    expect(pnlStatement(p).at(-1)).toMatchObject({ value: 40, memo: true });
  });
});

describe("the slip's unit", () => {
  it("prints metres as m, at a cloth shop only", () => {
    expect(slipUnit(shop, "meter")).toBe("m");
    expect(slipUnit(shop, "Suit")).toBe("Suit");
    expect(slipUnit(shop, "gaz")).toBe("gaz");
    expect(slipUnit({ store_type: "other" }, "meter")).toBe("meter");
  });
});

describe("automatic suit price", () => {
  const set = clothSettingsOf({ suit_percent: 20, suit_meters: 4, category_meters: { cotton: 4.5 }, suit_pricing: "auto" });
  const auto = (p: object) => suitPriceOf({ price: 500, suit_pricing: "auto", ...p }, set);
  it("is (metre price + %) × metres", () => expect(auto({})).toBe(2400));
  it("takes the category's metres, and the product's own over them", () => {
    expect(auto({ category_id: "cotton" })).toBe(2700);
    expect(auto({ category_id: "cotton", suit_meters: 5 })).toBe(3000);
  });
  it("takes the product's own %, 0 included", () => {
    expect(auto({ suit_percent: 50 })).toBe(3000);
    expect(auto({ suit_percent: 0 })).toBe(2000);
  });
  // The shop's own examples.
  it.each([[4380, 4350], [4530, 4500], [4350, 4350], [4399.99, 4350], [40, 40]])("%s sells at %s", (exact, sells) =>
    expect(auto({ price: exact, suit_percent: 0, suit_meters: 1 })).toBe(sells));
  it("never rounds a price typed by hand", () => {
    expect(suitPriceOf({ price: 500, suit_price: 4380, suit_pricing: "manual" }, set)).toBe(4380);
    expect(suitPriceOf({ price: 500, suit_price: 4380 }, set)).toBe(4380);
  });
  it("follows a size's own metre price", () => expect(variantSuitPriceOf({ price: 500, suit_pricing: "auto" }, 510, set)).toBe(2400));
  it("a new product starts the way the shop chose; an old one stays by hand", () => {
    const sh = { ...shop, cloth_settings: set };
    expect(clothPricesToSave(sh, { price: 500, unit: "meter" })).toMatchObject({ suit_pricing: "auto", suit_price: 2400 });
    expect(clothPricesToSave(sh, { id: "x", price: 500, suit_price: 4380, unit: "meter" })).toMatchObject({ suit_pricing: "manual", suit_price: 4380 });
  });
});
