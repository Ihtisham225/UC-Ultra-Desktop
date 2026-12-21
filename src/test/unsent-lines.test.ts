import { describe, it, expect } from "vitest";
import { orphanedLines, unsentLines, type QueuedOp } from "@/lib/unsentLines";

/**
 * Tech Town Swat, 2026-12-21: a purchase reached the server without its four
 * lines (the server refused them for half an hour), so the voucher and Edit —
 * both read from the server — showed it empty, and the owner deleted it. The
 * lines then stayed in the till's queue for good, refused as parent-missing.
 */

const line = (id: string, purchaseId: string): QueuedOp => ({
  qid: `purchase_items:${id}:1`, table: "purchase_items", recordId: id, op: "upsert",
  payload: { id, purchase_id: purchaseId, product_name: "3 in 1 Cable" },
});
const purchase = (id: string): QueuedOp => ({
  qid: `purchases:${id}:1`, table: "purchases", recordId: id, op: "upsert", payload: { id },
});
const missing = (op: QueuedOp) => ({ table: op.table, recordId: op.recordId, status: "parent-missing" });

describe("unsentLines", () => {
  it("finds the lines of one purchase still waiting to upload", () => {
    const q = [line("a", "P"), line("b", "P"), line("c", "OTHER"), purchase("P")];
    expect(unsentLines(q, "purchase_items", "P").map((o) => o.recordId)).toEqual(["a", "b"]);
  });

  it("finds nothing once they have uploaded", () => {
    expect(unsentLines([purchase("P")], "purchase_items", "P")).toEqual([]);
  });

  it("ignores a queued delete of a line", () => {
    const del = { ...line("a", "P"), op: "delete" };
    expect(unsentLines([del], "purchase_items", "P")).toEqual([]);
  });
});

describe("orphanedLines — lines whose purchase is gone everywhere", () => {
  it("drops lines of a purchase deleted on the server and no longer on the till", () => {
    const q = [line("a", "P"), line("b", "P")];
    expect(orphanedLines(q.map(missing), q, () => false).map((o) => o.recordId)).toEqual(["a", "b"]);
  });

  it("keeps lines whose purchase is still waiting to upload", () => {
    const q = [purchase("P"), line("a", "P")];
    expect(orphanedLines([missing(q[1])], q, () => false)).toEqual([]);
  });

  it("keeps lines whose purchase the till still holds (it may not have arrived yet)", () => {
    const q = [line("a", "P")];
    expect(orphanedLines(q.map(missing), q, (t, id) => t === "purchases" && id === "P")).toEqual([]);
  });

  it("drops nothing for any other refusal", () => {
    const q = [line("a", "P")];
    expect(orphanedLines([{ table: "purchase_items", recordId: "a", status: "error: cached plan" }], q, () => false)).toEqual([]);
  });

  it("leaves bill lines alone (bills are voided through their own path)", () => {
    const op: QueuedOp = { qid: "sale_items:x:1", table: "sale_items", recordId: "x", op: "upsert", payload: { sale_id: "S" } };
    expect(orphanedLines([missing(op)], [op], () => false)).toEqual([]);
  });
});
