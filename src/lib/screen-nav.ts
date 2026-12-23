/**
 * The page's own query string, supplied by whichever app is rendering a shared
 * screen.
 *
 * ⚠️ A shared screen must never import `next/navigation`: the desktop has no
 * such module, and a `tsc` pass does NOT catch it — only the terminal's own
 * bundler does. The web passes Next's `useSearchParams` / `router.replace`, the
 * desktop react-router's `useSearchParams`, whose setter is also the only safe
 * way to touch the query there (its router is a HashRouter, so writing the
 * address by hand drops the fragment and throws the user back to the app root).
 */
export interface ScreenNav {
  /** The current query string, without its leading "?". */
  query: string;
  /** Replace the query string, leaving no history entry. Empty clears it. */
  setQuery: (query: string) => void;
}
