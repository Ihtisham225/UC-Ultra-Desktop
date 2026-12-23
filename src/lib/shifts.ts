/**
 * Shifts, and the only place lateness is decided.
 *
 * ⚠️⚠️ **Late, early leave and overtime are worked out HERE, on the server.**
 * UHMS computed them in the browser and posted them with the record
 * (`CheckInOutCard.tsx`), so anyone checking in an hour late could simply send
 * `is_late: false`, and the check-in time itself was the browser's clock. These
 * minutes decide a wage, and a terminal's clock is routinely hours out in this
 * codebase's own history (a till ran 12h fast on 2026-09-30; another was in the
 * wrong time zone on 2026-11-07). Never accept either from a form.
 *
 * Pure: no Prisma, no React, no `new Date()` of its own — the caller passes the
 * moment, so a test can pin it and the server can supply its own clock.
 */

export const SHIFT_TYPES = ["morning", "evening", "night"] as const;
export type ShiftType = (typeof SHIFT_TYPES)[number];

// ⚠️ `type`, not `interface`: these are written straight into a Prisma Json
// column, and an interface has no implicit index signature, so TypeScript
// refuses it as `InputJsonValue`.
export type ShiftHours = {
  start: string;
  end: string;
};
export type ShiftTimes = {
  morning: ShiftHours;
  evening: ShiftHours;
  night: ShiftHours;
  /** Minutes of lateness forgiven before a check-in counts as late. */
  grace_minutes: number;
};

/** UHMS's own hours, so a migrated hospital's rosters mean the same thing. */
export const DEFAULT_SHIFT_TIMES: ShiftTimes = {
  morning: { start: "06:00", end: "14:00" },
  evening: { start: "14:00", end: "22:00" },
  night: { start: "22:00", end: "06:00" },
  grace_minutes: 10,
};

export const SHIFT_LABEL: Record<ShiftType, string> = {
  morning: "Morning",
  evening: "Evening",
  night: "Night",
};

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * Read the shop's stored hours. Anything missing or malformed falls back to the
 * default for that field alone — a shop that has only ever set its morning
 * shift keeps sensible evenings and nights.
 */
export function shiftTimesOf(raw: unknown): ShiftTimes {
  const out: ShiftTimes = {
    morning: { ...DEFAULT_SHIFT_TIMES.morning },
    evening: { ...DEFAULT_SHIFT_TIMES.evening },
    night: { ...DEFAULT_SHIFT_TIMES.night },
    grace_minutes: DEFAULT_SHIFT_TIMES.grace_minutes,
  };
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  for (const t of SHIFT_TYPES) {
    const v = r[t];
    if (!v || typeof v !== "object") continue;
    const { start, end } = v as Record<string, unknown>;
    if (typeof start === "string" && HHMM.test(start)) out[t].start = start;
    if (typeof end === "string" && HHMM.test(end)) out[t].end = end;
  }
  const g = r.grace_minutes;
  if (typeof g === "number" && Number.isFinite(g) && g >= 0 && g <= 240) {
    out.grace_minutes = Math.round(g);
  }
  return out;
}

/** "06:00 – 14:00", for a chip beside the shift's name. */
export const shiftRange = (t: ShiftType, times: ShiftTimes) =>
  `${times[t].start} – ${times[t].end}`;

export function isShiftType(v: unknown): v is ShiftType {
  return typeof v === "string" && (SHIFT_TYPES as readonly string[]).includes(v);
}

/**
 * When a shift on a given day starts and ends, as instants.
 *
 * ⚠️ A night shift ENDS BEFORE IT STARTS on the clock (22:00 → 06:00), so its
 * end is the next day. Comparing a 01:00 check-out against a 06:00 end on the
 * same date would read as eight hours early.
 *
 * ⚠️ `day` is a plain "yyyy-MM-dd" and is split, never `new Date()`-parsed: a
 * bare date string parses as UTC midnight, which is the day before west of
 * Greenwich. `tzOffsetMinutes` is the shop's offset from UTC (what
 * `-new Date().getTimezoneOffset()` gives in the browser), so the server can
 * reason in the hospital's own hours rather than its own.
 */
export function shiftWindow(
  day: string,
  type: ShiftType,
  times: ShiftTimes,
  tzOffsetMinutes = 0,
): { start: Date; end: Date } {
  const [y, m, d] = day.split("-").map(Number);
  const at = (hhmm: string, addDays = 0) => {
    const [hh, mm] = hhmm.split(":").map(Number);
    return new Date(Date.UTC(y, m - 1, d + addDays, hh, mm) - tzOffsetMinutes * 60_000);
  };
  const start = at(times[type].start);
  let end = at(times[type].end);
  if (end.getTime() <= start.getTime()) end = at(times[type].end, 1);
  return { start, end };
}

export interface Punctuality {
  is_late: boolean;
  minutes_late: number;
  is_early_leave: boolean;
  minutes_early: number;
  is_overtime: boolean;
  minutes_overtime: number;
}

const EMPTY: Punctuality = {
  is_late: false, minutes_late: 0,
  is_early_leave: false, minutes_early: 0,
  is_overtime: false, minutes_overtime: 0,
};

/**
 * How a day's check-in and check-out sit against the shift they belong to.
 *
 * With no shift assigned there is nothing to be late for, so everything reads
 * false — a shop that does not roster still gets a working register, it just
 * gets no judgement with it.
 */
export function punctuality(args: {
  day: string;
  shiftType?: string | null;
  checkInAt?: Date | null;
  checkOutAt?: Date | null;
  times: ShiftTimes;
  tzOffsetMinutes?: number;
  /** Minutes past the shift's end that still count as simply finishing up. */
  overtimeAfterMinutes?: number;
}): Punctuality {
  const { day, shiftType, checkInAt, checkOutAt, times } = args;
  if (!isShiftType(shiftType)) return { ...EMPTY };
  const { start, end } = shiftWindow(day, shiftType, times, args.tzOffsetMinutes ?? 0);
  const mins = (a: Date, b: Date) => Math.round((a.getTime() - b.getTime()) / 60_000);
  const out = { ...EMPTY };

  if (checkInAt) {
    const late = mins(checkInAt, start);
    if (late > times.grace_minutes) {
      out.is_late = true;
      out.minutes_late = late;
    }
  }
  if (checkOutAt) {
    const early = mins(end, checkOutAt);
    if (early > 0) {
      out.is_early_leave = true;
      out.minutes_early = early;
    } else {
      // Leaving after the shift ends is overtime, past a few minutes of
      // tidying up. The default of 0 means any minute over counts, which is
      // what UHMS recorded when its user ticked the box.
      const over = -early;
      if (over > (args.overtimeAfterMinutes ?? 0)) {
        out.is_overtime = true;
        out.minutes_overtime = over;
      }
    }
  }
  return out;
}

/** "1h 20m", "45m" — for the chip that says how late somebody was. */
export function formatMinutes(n: number): string {
  const m = Math.abs(Math.round(n));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h}h ${rest}m` : `${h}h`;
}

/**
 * How far ahead of UTC a time zone is, in minutes, at a given moment.
 *
 * ⚠️ Worked out from the zone's own name, NOT taken from the browser: a staff
 * member's laptop can be set to anything, and the offset decides whether they
 * were late. The moment matters because of daylight saving — a zone that
 * observes it is a different offset in June than in December, so a shift window
 * must be built with the offset in force on the day in question.
 *
 * An unknown or malformed zone falls back to UTC rather than throwing: a typo
 * in Settings must not take attendance down.
 */
export function tzOffsetMinutesFor(timeZone: string | null | undefined, at: Date): number {
  if (!timeZone) return 0;
  try {
    // The zone's own wall-clock reading of this instant, read back as if UTC —
    // the difference between the two IS the offset.
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour12: false,
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(at);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    // "24" is how some runtimes render midnight with hour12: false.
    const hour = get("hour") % 24;
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), hour, get("minute"), get("second"));
    // asUtc has no milliseconds, so the difference can be under a second out;
    // rounding to whole minutes absorbs that.
    return Math.round((asUtc - at.getTime()) / 60_000);
  } catch {
    return 0;
  }
}

/**
 * The calendar day a moment falls on in a given zone, as "yyyy-MM-dd".
 *
 * ⚠️ `toISOString().slice(0, 10)` is the UTC day, which is the WRONG day for
 * anyone east of Greenwich after their evening — a Karachi check-in at 02:00
 * would be filed under the previous date, and the day sheet would show it
 * missing.
 */
export function dayInZone(at: Date, timeZone: string | null | undefined): string {
  const offset = tzOffsetMinutesFor(timeZone, at);
  return new Date(at.getTime() + offset * 60_000).toISOString().slice(0, 10);
}
