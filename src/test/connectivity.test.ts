import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  WEAK_FOR_MS,
  isOnline,
  isWeak,
  noteNetworkFailure,
  noteNetworkSuccess,
  onConnectionChange,
  withinDeadline,
} from "@/lib/connectivity";

/**
 * A weak line reports navigator.onLine === true while every request takes
 * minutes. One timeout must make the screens stop waiting on the server (NIAZ
 * OIL SWAT: a 15-minute bill), and the first answer must undo it.
 */
describe("connectivity", () => {
  beforeEach(() => {
    noteNetworkSuccess();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  });

  it("a network failure marks the line weak for a while, then it expires", () => {
    const t = 1_000_000;
    noteNetworkFailure(t);
    expect(isWeak(t + 1)).toBe(true);
    expect(isOnline(t + 1)).toBe(false);
    expect(isWeak(t + WEAK_FOR_MS + 1)).toBe(false);
    expect(isOnline(t + WEAK_FOR_MS + 1)).toBe(true);
  });

  it("any answer from the server clears it at once", () => {
    noteNetworkFailure();
    expect(isOnline()).toBe(false);
    noteNetworkSuccess();
    expect(isOnline()).toBe(true);
  });

  it("no connection at all is never 'online'", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    expect(isOnline()).toBe(false);
  });

  it("tells listeners when the line turns weak and when it recovers, once each", () => {
    const seen: boolean[] = [];
    const stop = onConnectionChange((w) => seen.push(w));
    noteNetworkFailure();
    noteNetworkFailure();
    noteNetworkSuccess();
    noteNetworkSuccess();
    stop();
    expect(seen).toEqual([true, false]);
  });

  it("withinDeadline stops waiting but does not cancel the work", async () => {
    vi.useFakeTimers();
    let finished = false;
    const slow = new Promise<string>((r) => setTimeout(() => { finished = true; r("done"); }, 10_000));
    const waiting = withinDeadline(slow, 1_000);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await waiting).toEqual({ done: false });
    expect(finished).toBe(false);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(finished).toBe(true);
    vi.useRealTimers();
  });

  it("withinDeadline hands back a value that arrives in time", async () => {
    expect(await withinDeadline(Promise.resolve(42), 1_000)).toEqual({ done: true, value: 42 });
  });
});
