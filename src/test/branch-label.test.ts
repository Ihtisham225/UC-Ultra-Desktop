import { describe, expect, it } from "vitest";
import { branchDot, branchLabel, BRANCH_COLORS, type BranchLike } from "@/lib/branch-label";

const make = (...names: string[]): BranchLike[] => names.map((name, i) => ({ id: String(i), name }));
const labels = (all: BranchLike[]) => all.map((b) => branchLabel(b, all));

describe("branchLabel", () => {
  it("shows the part that differs", () => {
    expect(labels(make("NIAZ OIL TRADING COMPANY SWAT", "NIAZ OIL TRADING COMPANY KARACHI"))).toEqual(["Swat", "Karachi"]);
  });
  it("works when the place comes first", () => {
    expect(labels(make("Swat Oil Traders", "Karachi Oil Traders"))).toEqual(["Swat", "Karachi"]);
  });
  it("is not thrown off by an unrelated store", () => {
    expect(labels(make("Niaz Oil Swat", "Niaz Oil Karachi", "Tech Town"))).toEqual(["Swat", "Karachi", "Tech Town"]);
  });
  it("keeps the whole name when nothing is left or nothing is shared", () => {
    expect(labels(make("Tech Town", "Tech Town Swat"))).toEqual(["Tech Town", "Swat"]);
    expect(labels(make("Only Store"))).toEqual(["Only Store"]);
  });
  it("drops the punctuation round a place", () => {
    expect(labels(make("Niaz Oil - Swat", "Niaz Oil (Karachi)"))).toEqual(["Swat", "Karachi"]);
  });
  it("never gives two branches the same worked-out name", () => {
    expect(new Set(labels(make("Niaz Oil Swat", "Niaz Oil Karachi", "Tech Town Swat", "Tech Town Karachi"))).size).toBe(4);
    expect(labels(make("Same Name", "Same Name"))).toEqual(["Same Name", "Same Name"]);
  });
  it("uses the name saved in Settings", () => {
    const all = make("Niaz Oil Swat", "Niaz Oil Karachi");
    all[1].branch_label = " Main godown ";
    expect(labels(all)).toEqual(["Swat", "Main godown"]);
  });
});

describe("branchDot", () => {
  it("gives every branch its own colour, and a single store none", () => {
    const all = make("A", "B", "C");
    all[1].branch_color = BRANCH_COLORS[0].key;
    expect(new Set(all.map((b) => branchDot(b, all))).size).toBe(3);
    expect(branchDot(all[1], all)).toBe(BRANCH_COLORS[0].hex);
    const one = make("A");
    expect(branchDot(one[0], one)).toBeNull();
  });
});
