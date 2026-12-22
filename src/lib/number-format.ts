/**
 * How a counted number is written: `MR-2026-0001`, `CATH-0007`, `14`.
 *
 * Pure, and deliberately not server-only — Settings previews the format as it
 * is typed, and the server issues numbers with it, so both read this one file.
 * The counters themselves live in `shop_sequences` (see lib/receipt-number).
 *
 * This exists because a hospital's registration number is not a bare counter:
 * UHMS kept ten settings columns for it (prefix, suffix, separator, zero
 * padding and whether the year is part of it — twice over, for MR and CATH).
 * The same shape serves any sequence that wants a year in it, which plenty of
 * shops want for their invoices too.
 */

export interface NumberFormat {
  prefix: string;
  suffix: string;
  /** Between the parts. Empty glues them: `MR20260001`. */
  separator: string;
  /** Zero padding, so the register sorts and reads evenly. 0 = none. */
  padding: number;
  /**
   * Put the year in the number AND restart the count each January — the two
   * go together, because `MR-2026-0001` and `MR-2027-0001` are only distinct
   * while the year is printed.
   */
  includeYear: boolean;
}

/** The registers a hospital counts, and what they look like out of the box. */
export const REGISTER_FORMATS = {
  /** The patient's registration number, on every paper the hospital prints. */
  mr: { prefix: "MR", suffix: "", separator: "-", padding: 4, includeYear: true },
  /** The cath lab's own number, counted separately from the MR number. */
  cath: { prefix: "CATH", suffix: "", separator: "-", padding: 4, includeYear: true },
  /**
   * The case sheet's number. UHMS never numbered discharges at all; every
   * other document in this app is counted, and a case sheet nobody can quote
   * back is hard to find again.
   */
  discharge: { prefix: "DIS", suffix: "", separator: "-", padding: 4, includeYear: true },
} as const satisfies Record<string, NumberFormat>;

export type RegisterSequence = keyof typeof REGISTER_FORMATS;

export const REGISTER_LABEL: Record<RegisterSequence, string> = {
  mr: "MR number",
  cath: "Cath number",
  discharge: "Discharge number",
};

const MAX_PADDING = 12;

/**
 * One stored format, with anything missing or out of range filled in from the
 * register's default. An empty prefix is a deliberate choice of bare numbers
 * and is kept — `""` is not "unset" here, `undefined` is.
 */
export function numberFormatOf(
  seq: RegisterSequence,
  stored: unknown,
): NumberFormat {
  const base = REGISTER_FORMATS[seq];
  const raw = (stored && typeof stored === "object" ? (stored as Record<string, unknown>)[seq] : null) as
    | Record<string, unknown>
    | null
    | undefined;
  if (!raw || typeof raw !== "object") return { ...base };
  const str = (v: unknown, fallback: string, max: number) =>
    typeof v === "string" ? v.slice(0, max) : fallback;
  const padding = typeof raw.padding === "number" && Number.isFinite(raw.padding)
    ? Math.min(Math.max(Math.trunc(raw.padding), 0), MAX_PADDING)
    : base.padding;
  return {
    prefix: str(raw.prefix, base.prefix, 16),
    suffix: str(raw.suffix, base.suffix, 16),
    separator: str(raw.separator, base.separator, 4),
    padding,
    includeYear: typeof raw.includeYear === "boolean" ? raw.includeYear : base.includeYear,
  };
}

/** Every register's format, for a settings form or a preview. */
export function numberFormats(stored: unknown): Record<RegisterSequence, NumberFormat> {
  return {
    mr: numberFormatOf("mr", stored),
    cath: numberFormatOf("cath", stored),
    discharge: numberFormatOf("discharge", stored),
  };
}

/**
 * Write out number `n` of a register. `year` is only used when the format asks
 * for it, and the caller passes the year the count belongs to — never
 * today's, or a number issued at 23:59 on 31 December could print one year and
 * be counted under another.
 */
export function formatRegisterNumber(fmt: NumberFormat, n: number, year: number): string {
  const digits = String(Math.max(0, Math.trunc(n)));
  const counted = fmt.padding > 0 ? digits.padStart(fmt.padding, "0") : digits;
  const parts = [fmt.prefix, fmt.includeYear ? String(year) : "", counted].filter((p) => p !== "");
  return parts.join(fmt.separator) + fmt.suffix;
}

/** What the next number would look like — for the settings preview. */
export function sampleRegisterNumber(fmt: NumberFormat, year = new Date().getFullYear()): string {
  return formatRegisterNumber(fmt, 1, year);
}
