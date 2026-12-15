import { describe, it, expect } from "vitest";
import { partyFilter, partyNumberLabel, partyNumberMatches, partyNumberQuery } from "@/lib/party-number";

const row = (name: string, n: number | null, phone = "", id = "10011001-aaaa-4bbb-8ccc-100110011001") =>
  [`${name} ${phone} ${id}`, [String(n ?? "")]] as const;

describe("customer and supplier IDs", () => {
  it("labels an ID, and nothing for someone not synced yet", () => {
    expect(partyNumberLabel(1001)).toBe("#1001");
    expect(partyNumberLabel(null)).toBe("");
  });

  it("reads an ID however it is typed, and nothing from a name or a phone", () => {
    for (const s of ["1001", "#1001", " # 1001 ", "ID 1001", "id:1001"]) expect(partyNumberQuery(s)).toBe("1001");
    for (const s of ["Ali 1001", "0346-5692110", "03465692110", ""]) expect(partyNumberQuery(s)).toBe("");
  });

  it("matches from the start as it is typed", () => {
    expect(partyNumberMatches(1001, "#10")).toBe(true);
    expect(partyNumberMatches(1001, "001")).toBe(false);
    expect(partyNumberMatches(null, "1001")).toBe(false);
  });

  it("tells two people of one name apart, exact ID first", () => {
    const score = (r: ReturnType<typeof row>, s: string) => partyFilter(r[0], s, [...r[1]]);
    expect(score(row("Ali Khan", 1001), "1001")).toBe(1);
    expect(score(row("Ali Khan", 1002), "1001")).toBe(0);
    expect(score(row("Ali Khan", 10015), "1001")).toBe(0.9);
    // Somebody whose phone holds those digits still shows, below the person.
    expect(score(row("Omar", 1003, "03001001"), "1001")).toBe(0.5);
    expect(score(row("Ali Khan", 1002), "ali")).toBe(0.5);
  });

  it("never matches on the record's own uuid", () => {
    const r = row("Omar", null);
    expect(partyFilter(r[0], "aaaa", [...r[1]])).toBe(0);
    expect(partyFilter(r[0], "1001", [...r[1]])).toBe(0);
  });
});
