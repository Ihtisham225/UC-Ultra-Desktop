import { useCallback, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { isArrowKey, nextProduct } from "@/lib/product-arrows";

/**
 * Arrow keys over the till's products. The cursor STAYS in the search box — so
 * typing, scanning and the Enter chain work as ever — and the arrows move a
 * highlight; the search box's Enter adds whatever is highlighted.
 *
 * Cards carry `data-pos-product="<id>"` inside the element given `listRef`.
 * ⚠️ The highlight must go (`clear`) when the search text changes or the box
 * loses focus: Enter on an empty search means "checkout", and a highlight left
 * behind would add a product instead.
 *
 * A copy lives in the desktop's `src/hooks/useProductArrows.ts`.
 */
export function useProductArrows() {
  const listRef = useRef<HTMLDivElement>(null);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const clear = useCallback(() => setHighlighted(null), []);

  /** For the search box's onKeyDown. True = the key was used up here. */
  const onArrow = (e: KeyboardEvent<HTMLElement>): boolean => {
    if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
    if (e.key === "Escape" && highlighted) {
      e.preventDefault();
      clear();
      return true;
    }
    if (!isArrowKey(e.key) || !listRef.current) return false;
    const cards = Array.from(
      listRef.current.querySelectorAll<HTMLButtonElement>("[data-pos-product]:not(:disabled)"),
    );
    const from = cards.findIndex((c) => c.dataset.posProduct === highlighted);
    // Left/Right still move the cursor through typed text until a product is
    // highlighted.
    const typed = e.currentTarget instanceof HTMLInputElement && e.currentTarget.value !== "";
    if (from < 0 && typed && (e.key === "ArrowLeft" || e.key === "ArrowRight")) return false;

    const to = nextProduct(
      cards.map((c) => c.getBoundingClientRect()), from, e.key,
      getComputedStyle(listRef.current).direction === "rtl",
    );
    if (to === null) return false;
    e.preventDefault();
    if (to < 0) {
      clear();
      return true;
    }
    setHighlighted(cards[to].dataset.posProduct ?? null);
    cards[to].scrollIntoView({ block: "nearest" });
    return true;
  };

  return { listRef, highlighted, clear, onArrow };
}
