/**
 * Telling a USB/Bluetooth barcode scanner apart from a person typing.
 *
 * A "keyboard wedge" scanner types the barcode as ordinary key presses into
 * whatever has focus, then presses Enter (some send Tab). Nothing else marks
 * it as a scan, so the till used to treat it as typing: after one scan the
 * focus sat on the new line's quantity box, the next scan was typed INTO that
 * box (1 → 83…), and its Enter walked on to the price box — a second item
 * took two or three scans to register. With focus on nothing (a line just
 * removed) the scan was lost altogether.
 *
 * The difference is speed: a scanner sends a key every few milliseconds, a
 * person every 80–200 ms. A run of at least MIN_LENGTH characters, every gap
 * under MAX_GAP_MS and the average under MAX_AVG_GAP_MS, ended by Enter/Tab,
 * is a scan.
 *
 * Pure (no DOM), so it can be exercised on its own. COPIED verbatim to the
 * desktop, which pins it in src/test/barcode-wedge.test.ts.
 */

export const MIN_LENGTH = 4;
/** Slowest single gap a scanner is allowed (Bluetooth scanners can stutter). */
export const MAX_GAP_MS = 60;
/** Average gap across the whole run — the real test. */
export const MAX_AVG_GAP_MS = 35;

/** Keys a scanner may press between characters without ending the run. */
const PASS_THROUGH = new Set(["Shift", "CapsLock"]);

export type WedgeResult =
  /** A character: the first of a new run when `started`. */
  | { kind: "char"; started: boolean }
  /** A finished scan — the caller should swallow the terminator. */
  | { kind: "scan"; code: string }
  /** Anything else: not part of a scan. */
  | { kind: "other" };

export interface WedgeKey {
  key: string;
  /** Milliseconds; KeyboardEvent.timeStamp. */
  time: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  isComposing?: boolean;
}

export class WedgeDetector {
  private chars = "";
  private first = 0;
  private last = 0;

  reset() {
    this.chars = "";
    this.first = 0;
    this.last = 0;
  }

  /** The run so far (for tests and debugging). */
  get buffer() {
    return this.chars;
  }

  feed(k: WedgeKey): WedgeResult {
    if (k.isComposing || k.ctrlKey || k.metaKey || k.altKey) {
      this.reset();
      return { kind: "other" };
    }
    if (PASS_THROUGH.has(k.key)) return { kind: "other" };

    if (k.key === "Enter" || k.key === "Tab") {
      const code = this.chars;
      const isScan =
        code.length >= MIN_LENGTH &&
        k.time - this.last <= MAX_GAP_MS &&
        (this.last - this.first) / Math.max(1, code.length - 1) <= MAX_AVG_GAP_MS;
      this.reset();
      return isScan ? { kind: "scan", code: code.trim() } : { kind: "other" };
    }

    if (k.key.length !== 1) {
      this.reset();
      return { kind: "other" };
    }

    // Too long since the last key: this one starts a new run.
    const started = !this.chars || k.time - this.last > MAX_GAP_MS;
    if (started) {
      this.chars = "";
      this.first = k.time;
    }
    this.chars += k.key;
    this.last = k.time;
    return { kind: "char", started };
  }
}
