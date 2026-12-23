/**
 * What a discharge is worth, in one place.
 *
 * ⚠️⚠️ **A discharge is not an invoice.** Nobody is billed and nothing is owed.
 * The procedure fee is what the case EARNS; the consumables it used, the tests
 * run on it and every charge paid out of it are costs that come straight off
 * that figure:
 *
 *     total = procedures
 *             − included products    (the ones the procedure itself brings)
 *             − additional products  (anything added on top)
 *             − tests
 *             − doctor − hospital − staff − other charges
 *
 * Both product figures are LANDED COST, not what they were billed at, so
 * nothing is counted twice; splitting them is presentation and the total is
 * the same either way. A negative total is a loss, and says so.
 *
 * This is UHMS's `src/lib/dischargeTotals.ts` written out again, deliberately
 * to the letter: the migration imports years of `discharges.net_profit`, and a
 * figure computed even slightly differently here would make every imported case
 * disagree with its own slip. Pure, and copied verbatim to the desktop.
 */

const n = (v: unknown): number => (Number.isFinite(Number(v)) ? Number(v) : 0);

export interface DischargeParts {
  procedures?: number;
  tests?: number;
  /** Landed cost of the products the procedure itself includes. */
  includedProductsCost?: number;
  /** Landed cost of the products added on top in the form. */
  additionalProductsCost?: number;
  /** Both together, when the split is not to hand. */
  productsCost?: number;
  doctorCharges?: number;
  hospitalCharges?: number;
  staffCharges?: number;
  otherCharges?: number;
}

export interface DischargeMoney {
  procedures: number;
  tests: number;
  includedProductsCost: number;
  additionalProductsCost: number;
  productsCost: number;
  doctorCharges: number;
  hospitalCharges: number;
  staffCharges: number;
  otherCharges: number;
  charges: number;
  deductions: number;
  total: number;
  isLoss: boolean;
}

export function dischargeMoney(p: DischargeParts): DischargeMoney {
  const procedures = n(p.procedures);
  const tests = n(p.tests);
  const includedProductsCost = n(p.includedProductsCost);
  const additionalProductsCost = n(p.additionalProductsCost);
  // ⚠️ The split wins when either half was given, even as 0 — otherwise a case
  // with only bundled products would fall back to `productsCost` and count
  // them twice.
  const hasSplit = p.includedProductsCost !== undefined || p.additionalProductsCost !== undefined;
  const productsCost = hasSplit ? includedProductsCost + additionalProductsCost : n(p.productsCost);

  const doctorCharges = n(p.doctorCharges);
  const hospitalCharges = n(p.hospitalCharges);
  const staffCharges = n(p.staffCharges);
  const otherCharges = n(p.otherCharges);
  const charges = doctorCharges + hospitalCharges + staffCharges + otherCharges;

  const deductions = productsCost + tests + charges;
  const total = procedures - deductions;
  return {
    procedures,
    tests,
    includedProductsCost,
    additionalProductsCost,
    productsCost,
    doctorCharges,
    hospitalCharges,
    staffCharges,
    otherCharges,
    charges,
    deductions,
    total,
    isLoss: total < 0,
  };
}

/** A line of products on a case, as both the form and the stored row shape it. */
export interface DischargeLineLike {
  quantity: number;
  unit_price?: number;
  unit_cost?: number;
  /** Set when the procedure brought this line with it. */
  source_procedure_id?: string | null;
}

/** Products the procedure brought with it — billed at nothing. */
export const includedLines = <T extends DischargeLineLike>(items: T[] | null | undefined): T[] =>
  (items ?? []).filter((i) => !!i.source_procedure_id);

/** Products added on top of the procedure. */
export const additionalLines = <T extends DischargeLineLike>(items: T[] | null | undefined): T[] =>
  (items ?? []).filter((i) => !i.source_procedure_id);

/** Landed cost of a set of lines. */
export const linesCost = (lines: DischargeLineLike[] | null | undefined): number =>
  (lines ?? []).reduce((s, l) => s + n(l.unit_cost) * n(l.quantity), 0);

/**
 * Selling value of the products added on top. Shown on the slip so the
 * hospital can see what they would have been worth — deliberately NOT part of
 * the total, which counts their cost instead.
 */
export const billedItemsTotal = (items: DischargeLineLike[] | null | undefined): number =>
  additionalLines(items).reduce((s, i) => s + n(i.quantity) * n(i.unit_price), 0);

export const proceduresTotal = (rows: { cost: number }[] | null | undefined): number =>
  (rows ?? []).reduce((s, r) => s + n(r.cost), 0);

/** One test's fee, the four-way split added up. Contrast only when applied. */
export interface TestFeeLike {
  basic_fee?: number;
  doctor_fee?: number;
  contrast_applied?: boolean;
  contrast_fee?: number;
  result_fee?: number;
}
export const testLineTotal = (r: TestFeeLike): number =>
  n(r.basic_fee) + n(r.doctor_fee) + (r.contrast_applied ? n(r.contrast_fee) : 0) + n(r.result_fee);

export const testsTotal = (rows: TestFeeLike[] | null | undefined): number =>
  (rows ?? []).reduce((s, r) => s + testLineTotal(r), 0);

/** The money of a whole case, from its stored parts. One call, one answer. */
export function dischargeMoneyOf(input: {
  procedures: { cost: number }[];
  items: DischargeLineLike[];
  diagnoses: TestFeeLike[];
  doctor_charges?: number;
  hospital_charges?: number;
  staff_charges?: number;
  other_charges?: number;
}): DischargeMoney {
  return dischargeMoney({
    procedures: proceduresTotal(input.procedures),
    tests: testsTotal(input.diagnoses),
    includedProductsCost: linesCost(includedLines(input.items)),
    additionalProductsCost: linesCost(additionalLines(input.items)),
    doctorCharges: input.doctor_charges,
    hospitalCharges: input.hospital_charges,
    staffCharges: input.staff_charges,
    otherCharges: input.other_charges,
  });
}
