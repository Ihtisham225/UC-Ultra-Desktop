import { describe, expect, it } from "vitest";
import { nextProduct, type Box } from "@/lib/product-arrows";

/** Cards three across; `skip` leaves out the greyed ones. */
const grid = (n: number, skip: number[] = [], cols = 3): Box[] =>
  Array.from({ length: n }, (_, i) => i)
    .filter((i) => !skip.includes(i))
    .map((i) => ({ left: (i % cols) * 160, top: Math.floor(i / cols) * 200, width: 150 }));

describe("nextProduct", () => {
  it("starts on the first product, and Up does nothing before that", () => {
    for (const k of ["ArrowDown", "ArrowRight", "ArrowLeft"] as const) expect(nextProduct(grid(6), -1, k)).toBe(0);
    expect(nextProduct(grid(6), -1, "ArrowUp")).toBeNull();
    expect(nextProduct([], -1, "ArrowDown")).toBeNull();
  });
  it("moves up and down within a column", () => {
    expect(nextProduct(grid(9), 1, "ArrowDown")).toBe(4);
    expect(nextProduct(grid(9), 7, "ArrowUp")).toBe(4);
  });
  it("moves left and right, carrying on to the next row", () => {
    expect(nextProduct(grid(6), 1, "ArrowRight")).toBe(2);
    expect(nextProduct(grid(6), 2, "ArrowRight")).toBe(3);
    expect(nextProduct(grid(6), 3, "ArrowLeft")).toBe(2);
    expect(nextProduct(grid(6), 5, "ArrowRight")).toBe(5);
    expect(nextProduct(grid(6), 0, "ArrowLeft")).toBe(0);
  });
  it("goes back to the search from the first row, and stops at the last", () => {
    expect(nextProduct(grid(6), 2, "ArrowUp")).toBe(-1);
    expect(nextProduct(grid(6), 4, "ArrowDown")).toBe(4);
  });
  it("lands on the nearest card of a short last row", () => {
    expect(nextProduct(grid(5), 2, "ArrowDown")).toBe(4);
  });
  it("keeps its column past a greyed-out card", () => {
    // Card 3 is out of stock, so card 7 is index 6.
    expect(nextProduct(grid(9, [3]), 6, "ArrowUp")).toBe(3); // → card 4
    expect(nextProduct(grid(9, [3]), 2, "ArrowDown")).toBe(4); // → card 5
  });
  it("leaves Left and Right alone in a one-column list", () => {
    expect(nextProduct(grid(4, [], 1), 1, "ArrowRight")).toBeNull();
    expect(nextProduct(grid(4, [], 1), 1, "ArrowDown")).toBe(2);
  });
  it("flips Left and Right in Arabic", () => {
    expect(nextProduct(grid(6), 1, "ArrowLeft", true)).toBe(2);
    expect(nextProduct(grid(6), 1, "ArrowRight", true)).toBe(0);
  });
});
