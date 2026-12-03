import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * pushNow() is what a screen waits on when it needs its own rows on the server
 * (a bill's order number). It must upload and NOT download — the download is
 * what took minutes on a weak line — and must not race a sync in flight.
 */

const syncPush = vi.fn();
const syncPull = vi.fn();

vi.mock("@/lib/apiClient", () => ({
  getToken: () => "device-token",
  syncPush: (...a: unknown[]) => syncPush(...a),
  syncPull: (...a: unknown[]) => syncPull(...a),
}));

vi.mock("@/lib/localDb", () => ({
  SYNC_TABLES: [],
  getAllQueued: async () => [
    { qid: "q1", table: "sales", recordId: "s1", op: "upsert", payload: { id: "s1" }, queuedAt: 1 },
  ],
  removeFromQueue: async () => {},
  bulkUpsertLocal: async () => {},
  getLastPulledAt: async () => null,
  setLastPulledAt: async () => {},
  notifyChange: () => {},
  purgeLocalChildren: async () => {},
  pruneLocalRows: async () => 0,
  pruneOrphanChildren: async () => 0,
  wipeLocalShop: async () => {},
}));

const flush = () => new Promise<void>((r) => setTimeout(r, 0));

describe("pushNow", () => {
  beforeEach(() => {
    vi.resetModules();
    syncPush.mockReset();
    syncPull.mockReset();
    syncPush.mockResolvedValue({ results: [], pulled: {}, serverTime: "" });
    syncPull.mockResolvedValue({ changes: {}, serverTime: "" });
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  });

  it("uploads without downloading", async () => {
    const { pushNow } = await import("@/lib/syncEngine");
    await pushNow();
    expect(syncPush).toHaveBeenCalledTimes(1);
    expect(syncPull).not.toHaveBeenCalled();
  });

  it("does not wait behind a download already in progress", async () => {
    let release!: () => void;
    syncPull.mockImplementationOnce(() => new Promise((r) => { release = () => r({ changes: {}, serverTime: "" }); }));
    const { syncAll, pushNow } = await import("@/lib/syncEngine");

    const background = syncAll();
    await flush();
    expect(syncPush).toHaveBeenCalledTimes(1); // the background sync's own upload
    expect(syncPull).toHaveBeenCalledTimes(1); // …and its download, still crawling

    await pushNow(); // must finish while that download is still going
    expect(syncPush).toHaveBeenCalledTimes(2);

    release();
    await background;
  });

  it("never runs two uploads at once", async () => {
    let release!: () => void;
    syncPush.mockImplementationOnce(() => new Promise((r) => { release = () => r({ results: [], pulled: {}, serverTime: "" }); }));
    const { pushNow } = await import("@/lib/syncEngine");

    const first = pushNow();
    await flush();
    const second = pushNow();
    await flush();
    expect(syncPush).toHaveBeenCalledTimes(1); // the second waits for the first

    release();
    await first;
    await second;
    expect(syncPush).toHaveBeenCalledTimes(2);
  });

  it("does nothing with no connection", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const { pushNow } = await import("@/lib/syncEngine");
    await pushNow();
    expect(syncPush).not.toHaveBeenCalled();
  });
});
