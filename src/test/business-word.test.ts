import { afterEach, describe, expect, it } from "vitest";
import { businessWords, setBusinessType } from "@/lib/business-word";
import { printHeaderOptions } from "@/lib/print-header";
import { navSectionLabel } from "@/lib/app-nav";
import { balanceAfterLabel } from "@/lib/return-receipt";

describe("what the store calls itself", () => {
  afterEach(() => setBusinessType(null));

  it("follows the business type", () => {
    expect(businessWords("hospital")).toMatchObject({ one: "hospital", One: "Hospital", tab: "Hospital" });
    expect(businessWords("pharmacy").One).toBe("Pharmacy");
    expect(businessWords("supermarket").one).toBe("store");
    expect(businessWords("cafe").one).toBe("business");
  });

  it("is a shop for every other type, and before a store is known", () => {
    for (const t of ["phone", "oil", "handicraft", "other", "something-new", null]) {
      expect(businessWords(t)).toMatchObject({ one: "shop", tab: "Shop" });
    }
  });

  it("words settings, prints and the menu for the open store", () => {
    expect(printHeaderOptions()[0].label).toBe("Shop name");
    expect(navSectionLabel("Store")).toBe("Store");
    setBusinessType("hospital");
    expect(printHeaderOptions().map((o) => o.label)).toEqual(["Hospital name", "Logo", "Hospital name and logo"]);
    expect(balanceAfterLabel(-500).label).toBe("Hospital owes you");
    expect(navSectionLabel("Store")).toBe("Management");
  });
});
