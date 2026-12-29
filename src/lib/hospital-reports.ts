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
import type { HospitalRecordKind, HospitalRecords, RecordRange } from "@/lib/hospital-records";
import type { MoreReportsApi } from "@/lib/more-reports";
import type { Pnl } from "@/lib/pnl";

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

/** One thing sold at the hospital's till, net of what came back. */
export interface TillItemRow {
  id: string;
  name: string;
  /** Medicines, Lab tests, Procedures or Services. */
  kind: string;
  quantity: number;
  /** Before any discount given on the whole bill. */
  sales: number;
  cost: number;
  profit: number;
}

/** An item the procedures at the till used up. */
export interface TillUsedRow {
  id: string;
  name: string;
  unit: string | null;
  quantity: number;
  cost: number;
}

export interface TillReport {
  /** The till's own profit (lib/pnl), before the hospital's expenses and salaries. */
  pnl: Pnl;
  items: TillItemRow[];
  used: TillUsedRow[];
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
  /**
   * What was billed at the till, or null when this hospital has none and never
   * had. ⚠️ `statement.netProfit` is the CASES' side only; add
   * `till.pnl.grossProfit` for the whole hospital (see `hospitalNet`).
   */
  till?: TillReport | null;
}

/** The whole hospital's net profit: its cases and its till, less one set of expenses. */
export const hospitalNet = (r: Pick<HospitalReports, "statement" | "till">): number =>
  Math.round((r.statement.netProfit + (r.till?.pnl.grossProfit ?? 0)) * 100) / 100;

/** Each app passes its own: server actions on the web, `rpc()` on a terminal. */
export interface HospitalReportsApi {
  /** Every hospital tab, in ONE call over ONE set of cases. */
  reports: (from: string, to: string, fromISO: string, toISO: string) => Promise<HospitalReports>;
  /** One entry-by-entry report: discharges, purchases, attendance… */
  records: (kind: HospitalRecordKind, range: RecordRange) => Promise<HospitalRecords>;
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
