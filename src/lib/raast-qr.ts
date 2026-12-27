/**
 * The shop's own bank QR (Raast / 1Link / any EMV merchant QR) on its bills.
 *
 * ⚠️ The QR is the one the shop's BANK issued, stored as the text inside it.
 * This app never invents one: which bank, account and merchant it pays is
 * whatever the bank wrote. All this file does is check it is a whole, valid
 * EMV code and, when asked, put the bill's amount into a copy.
 *
 * ⚠️ Scanning pays the bank account. Nobody tells this app it happened, so a
 * bill is never marked paid by it.
 *
 * Pure. ⚠️ COPIED verbatim to the desktop.
 */
export interface RaastQrSettings {
  /** The text inside the bank's QR. */
  payload: string;
  /** Put the amount due in the code. Off until the shop has tried it with its bank's app. */
  with_amount: boolean;
  /** Printed under the code: "Meezan Bank · Ali Traders". */
  label: string;
}

/** CRC-16/CCITT-FALSE, as EMV merchant codes use (tag 63). */
export function crc16(text: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

type Field = { tag: string; value: string };

/** The code's top-level fields, or null when it isn't one. */
export function parseEmv(payload: string): Field[] | null {
  const out: Field[] = [];
  let i = 0;
  while (i < payload.length) {
    const head = payload.slice(i, i + 4);
    if (!/^\d{4}$/.test(head)) return null;
    const len = Number(head.slice(2));
    const value = payload.slice(i + 4, i + 4 + len);
    if (value.length !== len) return null;
    out.push({ tag: head.slice(0, 2), value });
    i += 4 + len;
  }
  return out.length ? out : null;
}

/** What is wrong with a pasted code, or null when it can be printed. */
export function raastProblem(payload: string): string | null {
  const p = payload.trim();
  if (!p) return "Paste the text inside your bank's QR, or choose a picture of it.";
  const fields = parseEmv(p);
  if (!fields || fields[0].tag !== "00") return "This isn't a bank payment QR.";
  const last = fields[fields.length - 1];
  if (last.tag !== "63" || last.value.length !== 4) return "This code is cut short. Copy it again.";
  if (crc16(p.slice(0, -4)) !== last.value.toUpperCase()) return "This code has a mistake in it. Copy it again.";
  if (fields.find((f) => f.tag === "01")?.value === "12") {
    return "This is a one-time code for a single payment. Use your shop's permanent QR.";
  }
  return null;
}

/** The merchant name the bank wrote in the code (tag 59). */
export const raastMerchant = (payload: string) => parseEmv(payload.trim())?.find((f) => f.tag === "59")?.value ?? null;

/** The bank's code with this bill's amount in it (tag 54), marked one-time (tag 01 = 12). */
export function raastWithAmount(payload: string, amount: number): string {
  const fields = parseEmv(payload.trim());
  if (!fields || !(amount > 0)) return payload.trim();
  const kept = fields.filter((f) => f.tag !== "63" && f.tag !== "54" && f.tag !== "01");
  kept.push({ tag: "01", value: "12" }, { tag: "54", value: String(Math.round(amount * 100) / 100) });
  kept.sort((a, b) => Number(a.tag) - Number(b.tag));
  const body = kept.map((f) => f.tag + String(f.value.length).padStart(2, "0") + f.value).join("") + "6304";
  return body + crc16(body);
}

/** The stored json, read safely; null = nothing to print. */
export function raastSettingsOf(raw: unknown): RaastQrSettings | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const payload = typeof r.payload === "string" ? r.payload.trim() : "";
  if (raastProblem(payload)) return null;
  return { payload, with_amount: r.with_amount === true, label: typeof r.label === "string" ? r.label.slice(0, 80) : "" };
}

/** The code to print on a bill with this much still to pay, or null for none. */
export function raastForBill(s: RaastQrSettings | null | undefined, due: number): string | null {
  if (!s || !(due > 0.004)) return null;
  return s.with_amount ? raastWithAmount(s.payload, due) : s.payload;
}
