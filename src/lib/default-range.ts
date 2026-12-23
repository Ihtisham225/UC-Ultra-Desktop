/**
 * What From and To start on when a page with a date filter opens
 * (Settings → Shop → "Date filters open on").
 *
 * With no choice made (null) every page keeps its own start — Sales on today,
 * Reports on the last 30 days, the Ledger on every date — which is what they
 * did before this existed. A choice applies to ALL of them, so a shop that
 * works month by month sees 1 December → 15 December everywhere.
 *
 * It is only where the boxes START: the quick buttons and typing still change
 * them, and a link to one bill, person or day opens on that, not on this.
 *
 * ⚠️ Like the date format (lib/date-format), the choice is MODULE STATE, set by
 * ShopProvider while it renders, so a useState initializer can read it. Every
 * new From/To filter must take its first value from `startRange`.
 *
 * ⚠️ COPIED verbatim to the desktop (pinned by its src/test/default-range.test.ts).
 */
import { presetRange } from "./analytics-window";

export type DefaultRange = "today" | "7d" | "30d" | "month" | "year";

export const DEFAULT_RANGE_OPTIONS: { value: DefaultRange; label: string }[] = [
  { value: "month", label: "This month (the 1st to today)" },
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "year", label: "This year (1 January to today)" },
];

export function defaultRangeOf(raw: unknown): DefaultRange | null {
  return DEFAULT_RANGE_OPTIONS.find((o) => o.value === raw)?.value ?? null;
}

let chosen: DefaultRange | null = null;

export function setDefaultRange(raw: unknown) {
  chosen = defaultRangeOf(raw);
}

export interface DayRange {
  from: string;
  to: string;
}

/** The From/To a page opens on: the shop's choice, else the page's `own`. Empty = no limit. */
export function startRange(own: DayRange, now = new Date()): DayRange {
  return chosen ? presetRange(chosen, now) : own;
}

/** For a page that normally opens on every date. */
export const ALL_DATES: DayRange = { from: "", to: "" };
