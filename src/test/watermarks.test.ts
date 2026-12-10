import { describe, it, expect, vi, beforeEach } from "vitest";
import { isLegacyWatermark, isWatermarkOf, syncShop, watermarkKey } from "@/lib/watermarks";

/**
 * Pull watermarks are per store. They were once shared by every store on the
 * terminal, so switching store asked for the new store's rows changed since
 * the OLD store's last pull — and everything older never came down.
 */

const A = "aaaaaaaa-0000-0000-0000-000000000001";
const B = "bbbbbbbb-0000-0000-0000-000000000002";

const signIn = (currentShopId: string, shops: string[]) =>
  localStorage.setItem("ucu.device.session", JSON.stringify({ currentShopId, shops: shops.map((id) => ({ id })) }));

describe("watermark keys", () => {
  it("keys by store and table, and tells the stores apart", () => {
    expect(watermarkKey(A, "sales")).toBe(`${A}|sales`);
    expect(isWatermarkOf(watermarkKey(A, "sales"), A)).toBe(true);
    expect(isWatermarkOf(watermarkKey(A, "sales"), B)).toBe(false);
    expect(isLegacyWatermark("sales")).toBe(true);
    expect(isLegacyWatermark(watermarkKey(A, "sales"))).toBe(false);
  });

  it("reads the store the token is scoped to, and whether it is the only one", () => {
    localStorage.clear();
    expect(syncShop()).toBeNull();
    signIn(A, [A]);
    expect(syncShop()).toEqual({ shopId: A, onlyShop: true });
    signIn(B, [A, B]);
    expect(syncShop()).toEqual({ shopId: B, onlyShop: false });
  });
});

const syncPull = vi.fn();
const getLastPulledAt = vi.fn();
const setLastPulledAt = vi.fn();

vi.mock("@/lib/apiClient", () => ({
  getToken: () => "device-token",
  syncPush: async () => ({ results: [], pulled: {} }),
  syncPull: (...a: unknown[]) => syncPull(...a),
}));

vi.mock("@/lib/localDb", () => ({
  SYNC_TABLES: ["products", "sales"],
  purgeLocalChildren: async () => {},
  pruneLocalRows: async () => 0,
  pruneOrphanChildren: async () => 0,
  getAllQueued: async () => [],
  removeFromQueue: async () => {},
  bulkUpsertLocal: async () => {},
  hasLocalShopRows: async () => false,
  wipeLocalShop: async () => {},
  getLastPulledAt: (...a: unknown[]) => getLastPulledAt(...a),
  setLastPulledAt: (...a: unknown[]) => setLastPulledAt(...a),
  notifyChange: () => {},
}));

describe("pullAll uses the open store's watermarks", () => {
  beforeEach(() => {
    localStorage.clear();
    syncPull.mockReset();
    getLastPulledAt.mockReset().mockResolvedValue(null);
    setLastPulledAt.mockReset();
  });

  it("reads and writes this store's watermarks", async () => {
    signIn(B, [A, B]);
    syncPull.mockResolvedValue({ changes: {}, serverTime: "t1", liveShopId: B });
    const { pullAll } = await import("@/lib/syncEngine");
    await pullAll();
    // Several stores: the old shared watermark can't be trusted.
    expect(getLastPulledAt).toHaveBeenCalledWith("products", B, false);
    expect(setLastPulledAt).toHaveBeenCalledWith("products", "t1", B);
    expect(setLastPulledAt).toHaveBeenCalledWith("sales", "t1", B);
  });

  it("a terminal with one store carries on from the old shared watermark", async () => {
    signIn(A, [A]);
    syncPull.mockResolvedValue({ changes: {}, serverTime: "t1", liveShopId: A });
    const { pullAll } = await import("@/lib/syncEngine");
    await pullAll();
    expect(getLastPulledAt).toHaveBeenCalledWith("products", A, true);
  });

  it("saves no watermark when the store was switched mid-pull", async () => {
    signIn(A, [A, B]);
    syncPull.mockResolvedValue({ changes: {}, serverTime: "t1", liveShopId: B });
    const { pullAll } = await import("@/lib/syncEngine");
    await pullAll();
    expect(setLastPulledAt).not.toHaveBeenCalled();
  });
});
