/**
 * How a diagnostic test is charged.
 *
 * A test is an ordinary product — it sells, reports and archives like
 * everything else — but a hospital splits its price four ways on the bill:
 * the basic charge, the reporting doctor's share, a contrast study when one
 * was used, and the charge for issuing the result. UHMS kept these on
 * `diagnosis_tests`; here they hang off the product in `product_fees`.
 *
 * ⚠️ These are a PRICE LIST. A discharge copies the figures onto its own line
 * (discharge_diagnoses) at the time of billing and never reads them back — the
 * hospital changing its rate must not rewrite last month's bills.
 *
 * Pure, and COPIED verbatim to the desktop.
 */

export interface ProductFees {
  basic_fee: number;
  doctor_fee: number;
  /** Radiology: a contrast study is charged on top, when it was used. */
  contrast_enabled: boolean;
  contrast_fee: number;
  result_fee: number;
}

/** The form holds them as typed text: "" and "12." are normal mid-keystroke. */
export interface ProductFeesDraft {
  basic_fee: string;
  doctor_fee: string;
  contrast_enabled: boolean;
  contrast_fee: string;
  result_fee: string;
}

export const emptyFees = (): ProductFeesDraft => ({
  basic_fee: "",
  doctor_fee: "",
  contrast_enabled: false,
  contrast_fee: "",
  result_fee: "",
});

const num = (s: string): number => {
  const n = parseFloat(s);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export const feesToDraft = (f: ProductFees | null | undefined): ProductFeesDraft =>
  f
    ? {
        basic_fee: f.basic_fee ? String(f.basic_fee) : "",
        doctor_fee: f.doctor_fee ? String(f.doctor_fee) : "",
        contrast_enabled: f.contrast_enabled,
        contrast_fee: f.contrast_fee ? String(f.contrast_fee) : "",
        result_fee: f.result_fee ? String(f.result_fee) : "",
      }
    : emptyFees();

export const draftToFees = (d: ProductFeesDraft): ProductFees => ({
  basic_fee: num(d.basic_fee),
  doctor_fee: num(d.doctor_fee),
  contrast_enabled: d.contrast_enabled,
  contrast_fee: d.contrast_enabled ? num(d.contrast_fee) : 0,
  result_fee: num(d.result_fee),
});

/** What the test comes to without a contrast study — what the bill usually says. */
export const feesTotal = (f: ProductFees): number =>
  f.basic_fee + f.doctor_fee + f.result_fee;

/** True once the hospital has actually filled something in. */
export const hasFees = (f: ProductFees): boolean =>
  feesTotal(f) > 0 || (f.contrast_enabled && f.contrast_fee > 0);
