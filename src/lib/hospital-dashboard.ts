/**
 * The hospital dashboard's figures, as the screen reads them.
 *
 * ⚠️ Shapes only, and no imports — `hospital-stats.ts`, which works them out,
 * is `server-only` (it reaches for prisma), so a terminal could not hold these
 * types if they lived there. COPIED verbatim to the desktop; keep the two in
 * step, since the terminal asks the same action for them.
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
  today_net: number;
  today_patients: number;
  /** This calendar month. */
  month_cases: number;
  month_procedures: number;
  month_consumables: number;
  month_tests: number;
  month_charges: number;
  month_net: number;
  month_margin: number;
  month_purchases: number;
  month_expenses: number;
  month_label: string;
  patients_total: number;
  /** Lots within the shop's expiry window, and those already past it. */
  expiring_lots: number;
  expired_lots: number;
  low_stock: number;
  top_procedures: TopProcedure[];
  recent: {
    id: string;
    number: string | null;
    patient_name: string;
    discharged_at: string;
    procedure: string;
    net: number;
  }[];
}
