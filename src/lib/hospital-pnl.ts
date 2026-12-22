/**
 * The hospital's own statement — the P&L for a store that has no sales.
 *
 * A hospital earns on procedures and spends on what each case consumed, so
 * `src/lib/pnl.ts` cannot describe it: there are no bills, no discounts, no
 * tax and no returns. The shape below is deliberately the same shape as that
 * statement, though, so the two read alike down the page.
 *
 * ⚠️⚠️ **The cost basis is the SNAPSHOT on each discharge line, not an average.**
 * The plan originally said "the same average landed-cost basis as the P&L", and
 * that was written before Phase 4 settled that a discharge records the actual
 * cost of the actual batch it drew from (`discharge_items.unit_cost`). An
 * average would be a second opinion about a figure the hospital has already
 * printed on a case sheet, and `discharges.net_profit` is stored from the
 * snapshot — so the report would disagree with both. One number, from the
 * lines. See docs/hospital-migration.md §2.11.
 *
 * Pure: no Prisma, no React. The server gathers the rows; this works them out.
 */

import { dischargeMoneyOf, type DischargeMoney } from "@/lib/discharge";

type Num = number | { toString(): string };
const n = (v: Num | null | undefined) => (v === null || v === undefined ? 0 : Number(v));

export interface HospitalCase {
  id: string;
  number?: string | null;
  discharged_at: string;
  patient_name?: string | null;
  procedures: { procedure_id?: string | null; procedure_name: string; cost: Num }[];
  items: {
    product_id: string;
    product_name: string;
    quantity: Num;
    unit_price: Num;
    unit_cost: Num;
    source_procedure_id?: string | null;
  }[];
  diagnoses: {
    product_id?: string | null;
    test_name: string;
    basic_fee: Num;
    doctor_fee: Num;
    contrast_applied: boolean;
    contrast_fee: Num;
    result_fee: Num;
  }[];
  staff: { staff_id?: string | null; staff_name: string; charges: Num }[];
  doctor_charges: Num;
  hospital_charges: Num;
  staff_charges: Num;
  other_charges: Num;
}

export interface HospitalPnlInput {
  cases: HospitalCase[];
  expenses: number;
  expensesByCategory?: { name: string; total: number }[];
  payroll?: number;
  depreciation?: number;
  assetGain?: number;
}

export interface HospitalPnl {
  /** What the procedures earned, before anything was paid out of them. */
  procedures: number;
  /** Consumables the procedure covered — a cost with no income against it. */
  includedCost: number;
  /** Consumables added on top, at cost. */
  additionalCost: number;
  consumables: number;
  /** What those added consumables were billed at — informational only. */
  consumablesBilled: number;
  tests: number;
  doctorCharges: number;
  hospitalCharges: number;
  staffCharges: number;
  otherCharges: number;
  charges: number;
  /** procedures − consumables − tests − charges. Can be negative. */
  netFromCases: number;
  /** Net from cases as a share of what the procedures earned, in %. */
  margin: number;
  expenses: number;
  expensesByCategory: { name: string; total: number }[];
  payroll: number;
  depreciation: number;
  assetGain: number;
  /** Expenses + salaries + depreciation. */
  overheads: number;
  netProfit: number;
  caseCount: number;
  /**
   * Consumable lines whose cost came out as 0 — a product that was never
   * bought through the app, or a line with no batch behind it. Their cost
   * counts as nothing, so the net reads HIGH by whatever they really cost.
   */
  uncosted: { lines: number; quantity: number };
}

/** One case's money, from its own stored lines. */
export function caseMoney(c: HospitalCase): DischargeMoney {
  // Decimals arrive from Prisma as objects; the formula takes numbers.
  return dischargeMoneyOf({
    procedures: c.procedures.map((p) => ({ cost: n(p.cost) })),
    items: c.items.map((i) => ({
      quantity: n(i.quantity),
      unit_price: n(i.unit_price),
      unit_cost: n(i.unit_cost),
      source_procedure_id: i.source_procedure_id ?? null,
    })),
    diagnoses: c.diagnoses.map((t) => ({
      basic_fee: n(t.basic_fee),
      doctor_fee: n(t.doctor_fee),
      contrast_applied: t.contrast_applied,
      contrast_fee: n(t.contrast_fee),
      result_fee: n(t.result_fee),
    })),
    doctor_charges: n(c.doctor_charges),
    hospital_charges: n(c.hospital_charges),
    staff_charges: n(c.staff_charges),
    other_charges: n(c.other_charges),
  });
}

export function computeHospitalPnl(input: HospitalPnlInput): HospitalPnl {
  let procedures = 0;
  let includedCost = 0;
  let additionalCost = 0;
  let consumablesBilled = 0;
  let tests = 0;
  let doctorCharges = 0;
  let hospitalCharges = 0;
  let staffCharges = 0;
  let otherCharges = 0;
  let uncostedLines = 0;
  let uncostedQty = 0;

  for (const c of input.cases) {
    const m = caseMoney(c);
    procedures += m.procedures;
    includedCost += m.includedProductsCost;
    additionalCost += m.additionalProductsCost;
    tests += m.tests;
    doctorCharges += m.doctorCharges;
    hospitalCharges += m.hospitalCharges;
    staffCharges += m.staffCharges;
    otherCharges += m.otherCharges;
    for (const i of c.items) {
      if (!i.source_procedure_id) consumablesBilled += n(i.unit_price) * n(i.quantity);
      if (n(i.unit_cost) === 0 && n(i.quantity) > 0) {
        uncostedLines += 1;
        uncostedQty += n(i.quantity);
      }
    }
  }

  const consumables = includedCost + additionalCost;
  const charges = doctorCharges + hospitalCharges + staffCharges + otherCharges;
  const netFromCases = procedures - consumables - tests - charges;
  const expenses = input.expenses;
  const payroll = input.payroll ?? 0;
  const depreciation = input.depreciation ?? 0;
  const assetGain = input.assetGain ?? 0;
  const overheads = expenses + payroll + depreciation;

  return {
    procedures,
    includedCost,
    additionalCost,
    consumables,
    consumablesBilled,
    tests,
    doctorCharges,
    hospitalCharges,
    staffCharges,
    otherCharges,
    charges,
    netFromCases,
    // ⚠️ Divided by what the procedures earned, NOT by a "net sales" figure —
    // a hospital has none, and dividing by the net would read as 100% whenever
    // a case covered its own costs exactly.
    margin: procedures > 0 ? (netFromCases / procedures) * 100 : 0,
    expenses,
    expensesByCategory: input.expensesByCategory ?? [],
    payroll,
    depreciation,
    assetGain,
    overheads,
    netProfit: netFromCases - overheads + assetGain,
    caseCount: input.cases.length,
    uncosted: { lines: uncostedLines, quantity: uncostedQty },
  };
}

// ---------------------------------------------------------------------------
// The report groupings. All pure, all over the same cases, so no two tabs can
// describe a different set of work.
// ---------------------------------------------------------------------------

export interface ProcedureRow {
  id: string;
  name: string;
  cases: number;
  earned: number;
  /** Consumables and tests on the cases this procedure appears on, at cost. */
  cost: number;
  net: number;
  margin: number;
}

/**
 * ⚠️ A case can carry more than one procedure, and its costs belong to the
 * case rather than to any one of them. Costs are therefore apportioned by each
 * procedure's share of the case's fee — never assigned whole to every
 * procedure, which would count one case's consumables twice.
 */
export function procedureRows(cases: HospitalCase[]): ProcedureRow[] {
  const rows = new Map<string, ProcedureRow>();
  for (const c of cases) {
    const m = caseMoney(c);
    const caseCost = m.includedProductsCost + m.additionalProductsCost + m.tests + m.charges;
    const fee = m.procedures;
    for (const p of c.procedures) {
      const key = p.procedure_id ?? p.procedure_name.trim().toLowerCase();
      const row = rows.get(key) ?? {
        id: key, name: p.procedure_name, cases: 0, earned: 0, cost: 0, net: 0, margin: 0,
      };
      const earned = n(p.cost);
      // With a fee of 0 there is nothing to apportion by, so the case's costs
      // are split evenly between its procedures instead of vanishing.
      const share = fee > 0 ? earned / fee : 1 / Math.max(1, c.procedures.length);
      row.cases += 1;
      row.earned += earned;
      row.cost += caseCost * share;
      rows.set(key, row);
    }
  }
  for (const r of rows.values()) {
    r.net = r.earned - r.cost;
    r.margin = r.earned > 0 ? (r.net / r.earned) * 100 : 0;
  }
  return [...rows.values()].sort((a, b) => b.earned - a.earned);
}

export interface ConsumableRow {
  id: string;
  name: string;
  quantity: number;
  cost: number;
  /** What it was billed at when it was added on top; 0 for bundled use. */
  billed: number;
  cases: number;
  /** Times it went out as part of a procedure rather than as an extra. */
  included_lines: number;
}

export function consumableRows(cases: HospitalCase[]): ConsumableRow[] {
  const rows = new Map<string, ConsumableRow>();
  for (const c of cases) {
    const seen = new Set<string>();
    for (const i of c.items) {
      const row = rows.get(i.product_id) ?? {
        id: i.product_id, name: i.product_name, quantity: 0, cost: 0, billed: 0,
        cases: 0, included_lines: 0,
      };
      const qty = n(i.quantity);
      row.quantity += qty;
      row.cost += n(i.unit_cost) * qty;
      if (i.source_procedure_id) row.included_lines += 1;
      else row.billed += n(i.unit_price) * qty;
      if (!seen.has(i.product_id)) {
        row.cases += 1;
        seen.add(i.product_id);
      }
      rows.set(i.product_id, row);
    }
  }
  return [...rows.values()].sort((a, b) => b.cost - a.cost);
}

export interface TestRow {
  id: string;
  name: string;
  count: number;
  total: number;
  contrast_count: number;
  doctor_fees: number;
}

export function testRows(cases: HospitalCase[]): TestRow[] {
  const rows = new Map<string, TestRow>();
  for (const c of cases) {
    for (const t of c.diagnoses) {
      const key = t.product_id ?? t.test_name.trim().toLowerCase();
      const row = rows.get(key) ?? {
        id: key, name: t.test_name, count: 0, total: 0, contrast_count: 0, doctor_fees: 0,
      };
      row.count += 1;
      row.total +=
        n(t.basic_fee) + n(t.doctor_fee) + n(t.result_fee) + (t.contrast_applied ? n(t.contrast_fee) : 0);
      if (t.contrast_applied) row.contrast_count += 1;
      row.doctor_fees += n(t.doctor_fee);
      rows.set(key, row);
    }
  }
  return [...rows.values()].sort((a, b) => b.total - a.total);
}

export interface PaidOutRow {
  id: string;
  name: string;
  /** "Staff" for a named member, else the kind of charge. */
  kind: string;
  cases: number;
  total: number;
}

/**
 * Who the fee went to. Named staff appear by name; the doctor, hospital and
 * other charges are lumps on the case with nobody named against them, so they
 * are reported as the lumps they are rather than invented into people.
 */
export function paidOutRows(cases: HospitalCase[]): PaidOutRow[] {
  const rows = new Map<string, PaidOutRow>();
  const add = (id: string, name: string, kind: string, amount: number) => {
    if (amount === 0) return;
    const row = rows.get(id) ?? { id, name, kind, cases: 0, total: 0 };
    row.cases += 1;
    row.total += amount;
    rows.set(id, row);
  };
  for (const c of cases) {
    add("doctor", "Doctor charges", "Charge", n(c.doctor_charges));
    add("hospital", "Hospital charges", "Charge", n(c.hospital_charges));
    add("other", "Other charges", "Charge", n(c.other_charges));
    for (const s of c.staff) {
      add(s.staff_id ?? `name:${s.staff_name.trim().toLowerCase()}`, s.staff_name, "Staff", n(s.charges));
    }
    // A case that recorded a staff total but named nobody — UHMS allowed it,
    // and leaving it out would make this tab disagree with the statement.
    const named = c.staff.reduce((sum, s) => sum + n(s.charges), 0);
    add("staff-unnamed", "Staff (not named)", "Charge", n(c.staff_charges) - named);
  }
  return [...rows.values()].sort((a, b) => b.total - a.total);
}
