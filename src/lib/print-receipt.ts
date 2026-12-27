/**
 * How the desktop app sends a receipt to paper: through the main process,
 * straight to the printer chosen in Settings → Receipt → Printer. ⚠️ The web
 * app has its OWN file of this name with the same exports (a browser can't
 * choose a printer), so the receipt dialogs are copied between the apps as-is.
 *
 * With no printer chosen nothing changes from before this existed: a roll slip
 * opens the system's print window, and an A4 or A5 one opens as a PDF.
 */
import { toast } from "sonner";
import { printDocumentA4 } from "@/lib/printA4";
import { printThermalHtml, stripAutoPrint } from "@/lib/printThermal";
import { htmlForPaper, loadPrintPrefs, type ReceiptKind, type ReceiptPaperSize } from "@/lib/receipt-paper";

export interface PrinterChoice { name: string; label: string; isDefault: boolean }

export const CAN_CHOOSE_PRINTER = typeof window !== "undefined" && !!window.electronAPI?.printSlip;

export async function listPrinters(): Promise<PrinterChoice[]> {
  const list = (await window.electronAPI?.getPrinters?.()) ?? [];
  return list
    .map((p) => ({ name: p.name, label: p.displayName || p.name, isDefault: !!p.isDefault }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** A subscription receipt and anything else that isn't a counter slip. */
export function printHtmlPage(html: string): void {
  void printRollSlip(html).catch((e) => toast.error(e instanceof Error ? e.message : "Could not print"));
}

/** Print on this computer's paper for that receipt, or on `paper` for this once. */
export async function printReceipt(kind: ReceiptKind, html: string, paper?: ReceiptPaperSize): Promise<void> {
  const size = paper ?? loadPrintPrefs().paper[kind];
  await send(htmlForPaper(html, size), size, kind);
}

/** A counter slip that is always on the roll (kitchen slip, lab token). */
export async function printRollSlip(html: string): Promise<void> {
  await send(html, "roll", "slip");
}

async function send(html: string, size: ReceiptPaperSize, name: string): Promise<void> {
  const prefs = loadPrintPrefs();
  const printer = size === "roll" ? prefs.rollPrinter : prefs.a4Printer;
  const api = window.electronAPI;
  if (printer && api?.printSlip) {
    const res = await api.printSlip(stripAutoPrint(html), printer, size);
    if (res.success) return;
    // Off, unplugged or renamed: the customer is waiting, so let the counter
    // pick another one now rather than failing.
    toast.warning(
      res.reason === "printer-missing"
        ? `The printer "${printer}" wasn't found. Choose one for this print, or change it in Settings → Receipt → Printer.`
        : `Couldn't print on "${printer}". Choose a printer for this print.`,
    );
  }
  // The PDF takes its size and direction from the page's own @page rule.
  if (size !== "roll") return printDocumentA4(html, `${name}-receipt`);
  try {
    await printThermalHtml(html);
  } catch (e) {
    // Closing the print window is a choice, not a failure.
    if (!/cancel/i.test(e instanceof Error ? e.message : String(e))) throw e;
  }
}
