/**
 * The hospital's case sheets, as the screen sees them.
 *
 * ⚠️ A discharge bills nobody — the figure on every row is what the hospital
 * KEPT on the case, and it can be negative. The arithmetic lives in
 * `src/lib/discharge.ts`; this file is only the shapes and the screen's api, so
 * the screen can be shared with the desktop terminal. They cannot be exported
 * from a `"use server"` module: Next turns every export of one into a server
 * reference and evaluates it as a value.
 */

export interface DischargeStaffDto {
  id: string;
  staff_id: string | null;
  staff_name: string;
  charges: number;
}

export interface DischargeProcedureDto {
  id: string;
  procedure_id: string | null;
  procedure_name: string;
  cost: number;
}

export interface DischargeItemDto {
  id: string;
  purchase_item_id: string | null;
  product_id: string;
  variant_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  unit_cost: number;
  line_total: number;
  source_procedure_id: string | null;
  batch_no: string | null;
  expiry_date: string | null;
}

export interface DischargeDiagnosisDto {
  id: string;
  product_id: string;
  test_name: string;
  basic_fee: number;
  doctor_fee: number;
  contrast_applied: boolean;
  contrast_fee: number;
  result_fee: number;
  notes: string | null;
}

export interface DischargeDto {
  id: string;
  number: string | null;
  patient_id: string;
  patient_name: string;
  patient_mr_no: string | null;
  /** It closed a recorded stay. */
  admission_id?: string | null;
  notes: string | null;
  payment_method: string;
  doctor_charges: number;
  hospital_charges: number;
  staff_charges: number;
  other_charges: number;
  procedure_cost: number;
  products_cost: number;
  /** The hospital's margin on the case. Negative = the case lost money. */
  net_profit: number;
  discharged_at: string;
  created_at: string;
  items: DischargeItemDto[];
  procedures: DischargeProcedureDto[];
  staff: DischargeStaffDto[];
  diagnoses: DischargeDiagnosisDto[];
}

export interface DischargeLotOption {
  id: string;
  product_id: string;
  variant_id: string | null;
  remaining_qty: number;
  unit_cost: number;
  selling_price: number | null;
  batch_no: string | null;
  expiry_date: string | null;
}

export interface DischargeFormData {
  patients: { id: string; name: string; mr_no: string | null; phone: string | null }[];
  products: { id: string; name: string; price: number; stock: number }[];
  lots: DischargeLotOption[];
  procedures: { id: string; name: string; cost: number; products: { product_id: string; quantity: number }[] }[];
  staff: { id: string; name: string }[];
  tests: {
    id: string;
    name: string;
    basic_fee: number;
    doctor_fee: number;
    contrast_fee: number;
    result_fee: number;
    category_name: string | null;
  }[];
}

/**
 * What the form sends. ⚠️ Written out by hand rather than inferred from the
 * action's zod schema, which lives in a `"use server"` module — keep the two in
 * step, and let the server be the one that validates.
 */
export interface SaveDischargeInput {
  id?: string | null;
  /** The stay it closes, on a new one made from Admissions. */
  admission_id?: string | null;
  patient_id: string;
  notes?: string | null;
  payment_method?: string;
  discharged_at: string;
  doctor_charges?: number;
  hospital_charges?: number;
  other_charges?: number;
  items?: {
    product_id: string;
    purchase_item_id?: string | null;
    variant_id?: string | null;
    quantity: number;
    unit_price?: number;
    source_procedure_id?: string | null;
  }[];
  procedures?: {
    procedure_id?: string | null;
    procedure_name?: string | null;
    cost?: number;
  }[];
  staff?: {
    staff_id?: string | null;
    staff_name?: string | null;
    charges?: number;
  }[];
  diagnoses?: {
    product_id: string;
    basic_fee?: number;
    doctor_fee?: number;
    contrast_applied?: boolean;
    contrast_fee?: number;
    result_fee?: number;
    notes?: string | null;
  }[];
}

/** Each app passes its own: server actions on the web, `rpc()` on a terminal. */
export interface DischargesApi {
  list: (
    page?: number,
    pageSize?: number,
    filters?: { from?: string | null; to?: string | null; q?: string | null; patient_id?: string | null },
  ) => Promise<{ rows: DischargeDto[]; total: number }>;
  /** With the stay or case sheet being opened, its own batches come too, even used up. */
  formData: (of?: { admission_id?: string | null; discharge_id?: string | null }) => Promise<DischargeFormData>;
  save: (
    input: SaveDischargeInput,
  ) => Promise<{ ok: true; id: string; number: string | null } | { ok: false; error: string }>;
  remove: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  /**
   * Put the finished case sheet in front of the user.
   *
   * ⚠️ The two apps do this differently and must keep doing so: the web parks
   * an A4-sized iframe off-screen and lets the document's own onload print
   * itself, while the desktop renders it to an A4 PDF in the MAIN process and
   * opens the viewer — a till's renderer prints on the chosen printer's default
   * paper, which on a shop with an 80mm receipt printer laid an A4 sheet out
   * 80mm wide. Rejects when it could not, so the screen can say so.
   */
  print: (html: string, name?: string) => Promise<void> | void;
}
