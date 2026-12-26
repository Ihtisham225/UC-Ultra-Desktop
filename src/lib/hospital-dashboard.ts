/**
 * The hospital dashboard's figures, as the screen reads them.
 *
 * ⚠️ Shapes only, and no imports — `hospital-stats.ts`, which works them out,
 * is `server-only` (it reaches for prisma), so a terminal could not hold these
 * types if they lived there. COPIED verbatim to the desktop; keep the two in
 * step, since the terminal asks the same action for them.
 *
 * ⚠️⚠️ **A money field typed `number | null` is null when this person may not
 * see what the hospital makes** (`lib/profit-visibility::canSeeProfit`: owner,
 * manager, or the "Profit & cost" permission). The figure is left out on the
 * SERVER, so it is not in the response at all — a front-desk account can admit
 * a patient and print a discharge without reading the hospital's margin. Null
 * rather than 0, so a hidden figure is an absent tile and never a tile saying
 * the hospital earned nothing. Anything added here that reveals profit must be
 * gated the same way.
 */

export interface TopProcedure {
  id: string;
  name: string;
  cases: number;
  earned: number;
}

export interface HospitalDashboard {
  /** Today, in the hospital's own day. */
  today_cases: number;
  today_procedures: number;
  /** Null when this person may not see profit — see the note above. */
  today_net: number | null;
  today_patients: number;
  /** This calendar month. */
  month_cases: number;
  month_procedures: number;
  /**
   * ⚠️ The three costs are gated with the net, not separately. Net is
   * procedures − consumables − tests − charges, so leaving the costs visible
   * while hiding the net hides nothing: anyone can do the subtraction.
   */
  month_consumables: number | null;
  month_tests: number | null;
  month_charges: number | null;
  month_net: number | null;
  month_margin: number | null;
  month_purchases: number;
  month_expenses: number;
  month_label: string;
  patients_total: number;
  /** Whether patients are admitted here (Settings → services). Missing = yes, as it always was. */
  admissions?: boolean;
  /**
   * The till (lib/hospital-services). Null when the hospital has none; the two
   * profits are also null when this person may not see profit.
   */
  till_today_sales?: number | null;
  till_today_bills?: number | null;
  till_month_sales?: number | null;
  till_today_profit?: number | null;
  till_month_profit?: number | null;
  /** Lots within the shop's expiry window, and those already past it. */
  expiring_lots: number;
  expired_lots: number;
  low_stock: number;
  top_procedures: TopProcedure[];
  /**
   * Privacy items this person keeps behind their authenticator code
   * (Settings → Security), of those that hide a figure HERE.
   *
   * ⚠️⚠️ This is what tells a masked figure apart from a forbidden one. Both
   * arrive zeroed or null, because in each case the real number is kept on the
   * server — but a key listed here means "yours, locked", which draws ••••••
   * and a Show button, while a figure missing with no key listed means "not
   * yours to see", which draws nothing at all. Read it through
   * `lockedHere(stats, key)` rather than testing the array by hand.
   */
  locked: string[];
  recent: {
    id: string;
    number: string | null;
    patient_name: string;
    discharged_at: string;
    procedure: string;
    /** Null when this person may not see profit. */
    net: number | null;
  }[];
}

/** Is this figure hidden behind this person's own code (rather than forbidden)? */
export function lockedHere(stats: Pick<HospitalDashboard, "locked">, key: string): boolean {
  return stats.locked.includes(key);
}
