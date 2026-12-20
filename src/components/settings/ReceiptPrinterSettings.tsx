/**
 * Settings → Receipt → Printer: which printer receipts go to, and which of them
 * print on an A4 page instead of the 80mm roll. Saved on THIS computer as soon
 * as it is changed. ⚠️ COPIED verbatim to the desktop; `lib/print-receipt` is
 * what differs (a browser can't choose a printer, the desktop app can).
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Printer, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  PAPER_LABEL, RECEIPT_KINDS, loadPrintPrefs, normalizePrintPrefs, savePrintPrefs, testSlipHtml,
  type ReceiptPaperSize, type ReceiptPrintPrefs,
} from "@/lib/receipt-paper";
import { CAN_CHOOSE_PRINTER, listPrinters, printReceipt, type PrinterChoice } from "@/lib/print-receipt";

const ASK = "__ask__";

export function ReceiptPrinterSettings({ shopName }: { shopName: string }) {
  const [prefs, setPrefs] = useState<ReceiptPrintPrefs>(() => normalizePrintPrefs(null));
  const [printers, setPrinters] = useState<PrinterChoice[]>([]);
  const [looking, setLooking] = useState(false);

  const look = async () => {
    setLooking(true);
    setPrinters(await listPrinters().catch(() => []));
    setLooking(false);
  };
  useEffect(() => {
    setPrefs(loadPrintPrefs());
    if (CAN_CHOOSE_PRINTER) void look();
  }, []);

  const change = (next: ReceiptPrintPrefs) => {
    setPrefs(next);
    savePrintPrefs(next);
  };
  const test = (paper: ReceiptPaperSize) =>
    void printReceipt("sale", testSlipHtml(shopName), paper)
      .catch((e) => toast.error(e instanceof Error ? e.message : "Couldn't print"));

  const printerRow = (
    label: string, help: string, paper: ReceiptPaperSize, field: "rollPrinter" | "a4Printer", ask: string,
  ) => {
    const chosen = prefs[field];
    // A printer that is off or unplugged still shows as the choice.
    const missing = chosen && !printers.some((p) => p.name === chosen);
    return (
      <div className="space-y-1.5">
        <Label htmlFor={field}>{label}</Label>
        <div className="flex gap-2">
          <Select value={chosen ?? ASK} onValueChange={(v) => change({ ...prefs, [field]: v === ASK ? null : v })}>
            <SelectTrigger id={field} className="flex-1 min-w-0"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ASK}>{ask}</SelectItem>
              {printers.map((p) => (
                <SelectItem key={p.name} value={p.name}>{p.label}{p.isDefault ? " (computer's default)" : ""}</SelectItem>
              ))}
              {missing && <SelectItem value={chosen}>{chosen} (not found)</SelectItem>}
            </SelectContent>
          </Select>
          <Button type="button" variant="outline" onClick={() => test(paper)}>Print a test</Button>
        </div>
        <p className="text-xs text-muted-foreground">{help}</p>
      </div>
    );
  };

  return (
    <Card className="shadow-card p-6 space-y-6 max-w-2xl">
      <div>
        <h3 className="font-semibold flex items-center gap-2"><Printer className="size-4 text-primary" /> Printer and paper</h3>
        <p className="text-sm text-muted-foreground">Saved on this computer only, so each counter can have its own printer.</p>
      </div>

      {CAN_CHOOSE_PRINTER ? (
        <div className="space-y-4">
          {printerRow("Receipt printer (80mm roll)", "With a printer chosen, receipts print straight away with no print window.", "roll", "rollPrinter", "Ask every time")}
          {printerRow("A4 printer", "With none chosen, an A4 receipt opens as a PDF to print or save.", "a4", "a4Printer", "Open as PDF")}
          <Button type="button" variant="ghost" size="sm" onClick={() => void look()} disabled={looking}>
            <RefreshCw className={`size-4 me-2 ${looking ? "animate-spin" : ""}`} /> Look for printers again
          </Button>
        </div>
      ) : (
        <div className="rounded-lg border p-3 space-y-3">
          <p className="text-sm text-muted-foreground">
            In a browser, you pick the printer in the print window, and the browser remembers the last one.
            To send receipts straight to a chosen printer, use the desktop app.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => test("roll")}>Test on 80mm</Button>
            <Button type="button" variant="outline" size="sm" onClick={() => test("a4")}>Test on A4</Button>
          </div>
        </div>
      )}

      <div className="space-y-3 border-t pt-4">
        <div>
          <Label>Print each one on</Label>
          <p className="text-xs text-muted-foreground">Every receipt also has a button to print it on the other paper once.</p>
        </div>
        {RECEIPT_KINDS.map(({ kind, label }) => (
          <div key={kind} className="flex items-center justify-between gap-4">
            <span className="text-sm">{label}</span>
            <Select
              value={prefs.paper[kind]}
              onValueChange={(v) => change({ ...prefs, paper: { ...prefs.paper, [kind]: v as ReceiptPaperSize } })}
            >
              <SelectTrigger className="w-40" aria-label={`Paper for ${label}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(PAPER_LABEL) as ReceiptPaperSize[]).map((p) => (
                  <SelectItem key={p} value={p}>{PAPER_LABEL[p]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
    </Card>
  );
}
