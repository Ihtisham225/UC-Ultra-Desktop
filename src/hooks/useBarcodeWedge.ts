import { useEffect, useRef } from "react";
import { WedgeDetector } from "@/lib/barcode-wedge";

/**
 * Hears a hand-held barcode scanner wherever the focus is (lib/barcode-wedge).
 *
 * Listens on window in the CAPTURE phase, so it sees a scan's Enter before the
 * focused field does — the Enter is swallowed, which stops it walking the
 * Enter chain or clicking a focused button (+, ×).
 *
 * The characters themselves still land in the focused field (we can't know
 * they were a scan until the run ends), so the field's text is put back to
 * what it held before the run, through the native setter and an `input`
 * event so React's onChange sees it. A page whose fields change STATE on
 * every keystroke (the till's quantity/amount boxes) should also snapshot
 * that state in `onRunStart` and put it back in `onScan`.
 *
 * COPIED verbatim to the desktop.
 */
export interface BarcodeWedgeOptions {
  /** Called with the scanned code. The terminator has already been swallowed. */
  onScan: (code: string) => void;
  /** Off while a dialog / picker that shouldn't receive scans is up. */
  enabled?: boolean;
  /** Return false to leave this keystroke's target alone (default: anything outside a dialog). */
  accept?: (target: Element | null) => boolean;
  /** A new run of fast keys began — snapshot anything a scan must undo. */
  onRunStart?: () => void;
}

const defaultAccept = (target: Element | null) =>
  !target?.closest?.("[role='dialog'], [role='alertdialog'], [cmdk-root], [role='listbox']");

function isTextField(el: Element | null): el is HTMLInputElement | HTMLTextAreaElement {
  return el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type !== "checkbox" && el.type !== "radio");
}

/** Set a controlled field's value so React notices. */
export function setFieldValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(el, value);
  else el.value = value;
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

export function useBarcodeWedge(opts: BarcodeWedgeOptions) {
  // Read through a ref so the listener is installed once and always sees the
  // page's current callbacks (a re-subscribe mid-scan would drop the run).
  const optsRef = useRef(opts);
  optsRef.current = opts;

  useEffect(() => {
    const detector = new WedgeDetector();
    let target: Element | null = null;
    let before: string | null = null;

    const onKey = (e: KeyboardEvent) => {
      const o = optsRef.current;
      if (o.enabled === false) { detector.reset(); return; }
      const res = detector.feed({
        key: e.key, time: e.timeStamp,
        ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, isComposing: e.isComposing,
      });
      if (res.kind === "char" && res.started) {
        target = document.activeElement;
        before = isTextField(target) ? target.value : null;
        o.onRunStart?.();
        return;
      }
      if (res.kind !== "scan" || !res.code) return;
      const at = (e.target as Element | null) ?? document.activeElement;
      if (!(o.accept ?? defaultAccept)(at)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (target && before !== null && isTextField(target) && target.value !== before) {
        setFieldValue(target, before);
      }
      target = null;
      before = null;
      o.onScan(res.code);
    };

    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
}
