import type { SyntheticEvent } from "react";
import type { LucideIcon } from "lucide-react";

/**
 * One row of the app sidebar. COPIED to the desktop; the look and the motion
 * are the `.side-*` rules in globals.css / index.css (copied too).
 *
 * The row is the same element whether the sidebar is open or shrunk to icons,
 * so it morphs between the two instead of being swapped. The app supplies the
 * link or button (each has its own router) with `className="side-item"` and
 * `{...sideItemGrow}`, and puts this inside it.
 */
export const SideItemBody = ({ icon: Icon, label, count = 0 }: { icon: LucideIcon; label: string; count?: number }) => (
  <>
    <span className="side-icon"><Icon /></span>
    <span className="side-label">{label}</span>
    {count > 0 && (
      <span className="side-count">
        <span aria-label={`${count} waiting`}>{count > 99 ? "99+" : count}</span>
      </span>
    )}
  </>
);

/** The same count sitting on the icon while the sidebar shows icons only. */
export const SideItemDot = ({ count }: { count: number }) =>
  count > 0 ? <span className="side-dot" aria-hidden="true">{count > 99 ? "99+" : count}</span> : null;

/** Tells the row how wide it must grow to show its whole name. */
const grow = (e: SyntheticEvent<HTMLElement>) => {
  const el = e.currentTarget;
  let width = 0;
  for (const child of Array.from(el.children)) width += (child as HTMLElement).offsetWidth;
  el.style.setProperty("--side-w", `${width}px`);
};

export const sideItemGrow = { onMouseEnter: grow, onFocus: grow };
