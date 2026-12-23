import { describe, expect, it } from "vitest";
import { checkRow, parseMoney, sheetTotals, sideOf, visiblePeople, type CollectPerson } from "@/lib/quick-collect";

const person = (key: string, remaining: number, more: Partial<CollectPerson> = {}): CollectPerson => ({
  side: "receive", key, name: key, phone: null, party_number: null, area: "", remaining, ...more,
});

describe("a row on the Bulk payments sheet", () => {
  it("reads amounts the way a counter types them", () => {
    expect(parseMoney("1,500")).toBe(1500);
    expect(parseMoney(" 12.5 ")).toBe(12.5);
    expect(parseMoney("")).toBe(0);
    for (const bad of ["abc", "-5", "1.2.3", ".", "1e5"]) expect(parseMoney(bad)).toBeNaN();
  });

  it("works out what is left, discount included", () => {
    expect(checkRow(1248, { amount: "48", discount: "100" })).toMatchObject({ left: 1100, advance: 0, error: null });
  });

  it("keeps money beyond the balance as an advance", () => {
    expect(checkRow(50, { amount: "80", discount: "" })).toMatchObject({ left: 0, advance: 30, error: null });
    expect(checkRow(0, { amount: "80", discount: "" })).toMatchObject({ advance: 80, error: null });
  });

  it("refuses a discount above what is owed, and a row that pays nothing", () => {
    expect(checkRow(50, { amount: "", discount: "60" }).error).toBeTruthy();
    expect(checkRow(50, { amount: "0", discount: "" }).error).toBeTruthy();
    expect(checkRow(50, { amount: "x", discount: "" }).error).toBeTruthy();
  });
});

it("puts each account on its own side", () => {
  expect(sideOf("owed_to_me")).toBe("receive");
  expect(sideOf("i_owe")).toBe("pay");
  // The page's "all directions" filter opens on receiving.
  expect(sideOf("all")).toBe("receive");
});

describe("who is listed", () => {
  const people = [
    person("Bilal", 100, { area: "Matta", party_number: 1002 }),
    person("Asad", 900, { area: "", phone: "0300-1" }),
    person("Waqas", 500, { area: "matta " }),
    person("Settled", 0, { area: "Kabal" }),
  ];
  const keys = (q: Partial<Parameters<typeof visiblePeople>[1]>) =>
    visiblePeople(people, { search: "", area: "", order: "name", ...q }).map((p) => p.key);

  it("leaves out settled customers until a search names them", () => {
    expect(keys({})).toEqual(["Asad", "Bilal", "Waqas"]);
    expect(keys({ search: "settled" })).toEqual(["Settled"]);
  });
  it("finds by ID and phone", () => {
    expect(keys({ search: "#1002" })).toEqual(["Bilal"]);
    expect(keys({ search: "0300" })).toEqual(["Asad"]);
  });
  it("filters and groups one area however it is spelt", () => {
    expect(keys({ area: "matta" })).toEqual(["Bilal", "Waqas"]);
    expect(keys({ order: "area" })).toEqual(["Bilal", "Waqas", "Asad"]);
    expect(keys({ order: "largest" })).toEqual(["Asad", "Waqas", "Bilal"]);
  });
  it("totals every typed row, whatever the search shows, and names the bad ones", () => {
    const t = sheetTotals(people, {
      Bilal: { amount: "60", discount: "10" }, Asad: { amount: "100.5", discount: "" },
      Waqas: { amount: "oops", discount: "" }, Settled: { amount: "", discount: "" },
    });
    expect(t).toEqual({ count: 2, amount: 160.5, discount: 10, problems: ["Waqas"] });
  });
});
