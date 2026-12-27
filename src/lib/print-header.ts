/**
 * What heads every print — the store's name, its logo, or both (Settings →
 * Receipt → All prints).
 *
 * ⚠️ Like the date format (lib/date-format), the choice is MODULE STATE, set
 * by ShopProvider while it renders: print pages are built in plain functions
 * and pop-up documents that can't call hooks. Every print must take its
 * heading from here — never write the shop's name into a print by hand.
 *
 * With no choice made (null), each slip keeps its own logo switch, which is
 * what every print did before this existed.
 *
 * Pure apart from that state. ⚠️ COPIED verbatim to the desktop.
 */

import { businessWords } from "./business-word";

export type PrintHeaderMode = "name" | "logo" | "both";

/** Worded for the open store: "Hospital name" for a hospital. */
export const printHeaderOptions = (): { value: PrintHeaderMode; label: string; help: string }[] => [
  { value: "name", label: `${businessWords().One} name`, help: "Only the name, on every print." },
  { value: "logo", label: "Logo", help: "Only your logo, on every print." },
  { value: "both", label: `${businessWords().One} name and logo`, help: "The logo with the name under it, on every print." },
];

export function printHeaderMode(raw: unknown): PrintHeaderMode | null {
  return raw === "name" || raw === "logo" || raw === "both" ? raw : null;
}

let state: { mode: PrintHeaderMode | null; logo: string | null } = { mode: null, logo: null };

export function setPrintHeader(mode: unknown, logo: string | null | undefined) {
  state = { mode: printHeaderMode(mode), logo: logo || null };
}

/** Whether one choice governs every print, so the slips' own logo switches don't apply. */
export const printHeaderIsSet = () => state.mode !== null;

export interface PrintHead {
  logo: string | null;
  /** Null when only the logo prints. */
  name: string | null;
}

/**
 * The heading for one print. `ownLogo` is the logo the slip's own switch would
 * print (null = switch off, or the print never had one). A shop with no logo
 * uploaded always gets its name — a print must never go out with no heading.
 */
export function printHead(name: string, ownLogo: string | null = null): PrintHead {
  if (state.mode === null) return { logo: ownLogo, name };
  const logo = ownLogo ?? state.logo;
  if (state.mode === "name" || !logo) return { logo: null, name };
  return state.mode === "logo" ? { logo, name: null } : { logo, name };
}

const esc = (v: string) =>
  v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** The heading as HTML. `wrap` draws the name the way that print always did. */
export function printHeadHtml(
  name: string,
  wrap: (escapedName: string) => string,
  opts: { ownLogo?: string | null; logoStyle?: string } = {},
): string {
  const h = printHead(name, opts.ownLogo ?? null);
  // Logo alone: if it can't load (a till offline), its alt text still names the shop.
  const style = opts.logoStyle ?? "display:block;margin:0 auto 6px;max-width:48mm;max-height:22mm;object-fit:contain";
  return (h.logo ? `<img src="${esc(h.logo)}" alt="${h.name ? "" : esc(name)}" style="${style}" />` : "") + (h.name ? wrap(esc(h.name)) : "");
}

/** The logo on an A4 sheet, whose heading sits at the left. */
export const A4_LOGO_STYLE = "display:block;max-width:60mm;max-height:20mm;object-fit:contain;margin-bottom:4px";
