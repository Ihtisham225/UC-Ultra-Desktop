import { describe, it, expect } from "vitest";
import { toLedgerPeople } from "@/lib/ledger-people";
import { buildLocalParty } from "@/lib/localParty";

/**
 * The ledger's person picker reads the terminal's own copy now — it used to ask
 * the server, so on a dead line the list was empty and no entry could be added.
 */
describe("toLedgerPeople", () => {
  it("lists parties that aren't archived, plus legacy customers never copied across", () => {
    const people = toLedgerPeople(
      [
        { id: "p1", name: "Zafar Oils", is_supplier: true },
        { id: "p2", name: "Akram", is_customer: true, is_supplier: false },
        { id: "p3", name: "Old Party", is_supplier: true, is_archived: true },
      ],
      [
        { id: "p2", name: "Akram (legacy copy)" },
        { id: "c1", name: "Bilal" },
      ],
    );
    expect(people.map((p) => p.name)).toEqual(["Akram", "Bilal", "Zafar Oils"]);
    expect(people.find((p) => p.id === "c1")).toMatchObject({ source: "customer", is_customer: true, is_supplier: false });
    expect(people.find((p) => p.id === "p1")).toMatchObject({ source: "party", is_supplier: true, is_customer: false });
  });
});

describe("buildLocalParty", () => {
  it("writes every role flag explicitly (is_supplier defaults TRUE on the server)", () => {
    const row = buildLocalParty("shop-1", { name: "  Akram ", phone: " 0300 ", roles: { is_customer: true } }, "2026-12-03T00:00:00.000Z");
    expect(row).toMatchObject({
      shop_id: "shop-1",
      name: "Akram",
      phone: "0300",
      is_customer: true,
      is_supplier: false,
      is_maker: false,
      is_processor: false,
      is_archived: false,
    });
    expect(row.id).toMatch(/^[0-9a-f-]{36}$/);
  });
});
