/**
 * What the hospital reports screen is handed.
 *
 * ⚠️ Shapes and the screen's api only — the action that fills them is in a
 * `"use server"` module, so these cannot live beside it. COPIED verbatim to the
 * desktop, which asks the very same action for them over the rpc bridge.
 */

import type {
  ConsumableRow,
  HospitalPnl,
  PaidOutRow,
  ProcedureRow,
  TestRow,
} from "@/lib/hospital-pnl";
import type { MoreReportsApi } from "@/lib/more-reports";

export interface CaseReportRow {
  id: string;
  number: string | null;
  discharged_at: string;
  patient_name: string;
  procedures: string;
  earned: number;
  goods: number;
  tests: number;
  charges: number;
  net: number;
}

export interface HospitalReports {
  statement: HospitalPnl;
  cases: CaseReportRow[];
  /** True when `cases` was cut short; the figures above still cover them all. */
  cases_capped: boolean;
  procedures: ProcedureRow[];
  consumables: ConsumableRow[];
  tests: TestRow[];
  paid_out: PaidOutRow[];
}

/** Each app passes its own: server actions on the web, `rpc()` on a terminal. */
export interface HospitalReportsApi {
  /** Every hospital tab, in ONE call over ONE set of cases. */
  reports: (from: string, to: string) => Promise<HospitalReports>;
  /** The shop's oldest record, for the "All" range. Null when it has none. */
  firstDay: () => Promise<string | null>;
  /** The shop-wide tabs every store type gets: payroll, assets, cash, cheques. */
  more: MoreReportsApi;
  /**
   * ⚠️ The web prints the page itself (its print CSS shows only the report);
   * the desktop renders it to an A4 PDF in the main process, because a
   * renderer's own print lays the page out on the chosen printer's default
   * paper — an A4 report came out 80mm wide on a till with a receipt printer.
   */
  print: (filename: string) => Promise<void> | void;
}
