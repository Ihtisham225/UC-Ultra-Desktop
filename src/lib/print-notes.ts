/**
 * Notes a shop prints at the foot of its own papers.
 *
 * UHMS kept `patient_print_note` and `discharge_print_note` as two settings
 * columns. They are the hospital's own words — a disclaimer, a line about
 * follow-up — so the import carries them rather than dropping them, and they
 * live in one `shops.print_notes` json column instead of two more columns.
 *
 * Pure, so Settings can preview what it is typing.
 */

export type PrintNotes = {
  /** Printed on the patient's own papers (registration slip). */
  patient: string;
  /** Printed at the foot of the case sheet. */
  discharge: string;
};

const EMPTY: PrintNotes = { patient: "", discharge: "" };

/** Anything missing or not a string reads as nothing to print. */
export function printNotesOf(raw: unknown): PrintNotes {
  if (!raw || typeof raw !== "object") return { ...EMPTY };
  const r = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 2000) : "");
  return { patient: str(r.patient), discharge: str(r.discharge) };
}

/** Both notes empty means there is nothing worth storing. */
export const hasPrintNotes = (n: PrintNotes) => !!(n.patient.trim() || n.discharge.trim());
