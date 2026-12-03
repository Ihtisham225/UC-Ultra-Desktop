import { describe, it, expect, vi } from "vitest";
import { loadAccountOptionsLocalFirst, toAccountOptions } from "@/lib/accountOptions";

/**
 * The AccountPicker hid itself when the server couldn't be reached, and a
 * PKR 100,000 khata payment at NIAZ OIL SWAT was saved with no account. The
 * list must come from the till's own copy.
 */
describe("account options", () => {
  it("drops archived accounts and keeps the server's order (cash, bank, wallet, then name)", () => {
    const list = toAccountOptions([
      { id: "w", name: "JazzCash", type: "wallet" },
      { id: "b2", name: "Meezan", type: "bank" },
      { id: "c", name: "cash", type: "cash" },
      { id: "b1", name: "HBL", type: "bank" },
      { id: "x", name: "Old", type: "bank", is_archived: true },
    ]);
    expect(list.map((a) => a.id)).toEqual(["c", "b1", "b2", "w"]);
  });

  it("never asks the server when the till already holds accounts", async () => {
    const remote = vi.fn(async () => []);
    const list = await loadAccountOptionsLocalFirst({
      shopId: () => "shop",
      local: async () => [{ id: "c", name: "cash", type: "cash" }],
      remote,
    });
    expect(list.map((a) => a.id)).toEqual(["c"]);
    expect(remote).not.toHaveBeenCalled();
  });

  it("falls back to the server only when the till has none yet", async () => {
    const list = await loadAccountOptionsLocalFirst({
      shopId: () => "shop",
      local: async () => [],
      remote: async () => [{ id: "srv", name: "Cash", type: "cash" }],
    });
    expect(list.map((a) => a.id)).toEqual(["srv"]);
  });
});
