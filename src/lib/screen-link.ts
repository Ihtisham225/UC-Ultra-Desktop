import type { ReactNode } from "react";

/**
 * A link, supplied by whichever app is rendering a shared screen.
 *
 * The web passes `next/link`, the desktop passes react-router's `Link`. Both
 * render a real anchor, so a middle click still opens the row in its own
 * window — which is why this is a component prop rather than an `onClick` that
 * calls `navigate()`.
 *
 * ⚠️ `href` is an app route ("/purchases?purchase=…"), never a URL. The
 * desktop runs on a HashRouter, and its Link turns the same path into
 * "#/purchases?purchase=…" itself.
 */
export type ScreenLink = (props: {
  href: string;
  className?: string;
  children: ReactNode;
}) => ReactNode;
