/**
 * "Print on A4" beside a receipt's Print button — or "Print on 80mm roll" when
 * this computer normally prints that receipt on A4. For the one customer who
 * wants the other size; the usual choice is in Settings → Receipt → Printer.
 * ⚠️ COPIED verbatim to the desktop.
 */
import { useEffect, useState } from "react";
import { FileText, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { loadPrintPrefs, type ReceiptKind, type ReceiptPaperSize } from "@/lib/receipt-paper";

export function OtherPaperButton({ kind, onPrint, className }: {
  kind: ReceiptKind;
  onPrint: (paper: ReceiptPaperSize) => void;
  className?: string;
}) {
  const [usual, setUsual] = useState<ReceiptPaperSize>("roll");
  useEffect(() => setUsual(loadPrintPrefs().paper[kind]), [kind]);
  const other: ReceiptPaperSize = usual === "a4" ? "roll" : "a4";
  return (
    <Button type="button" variant="outline" className={className} onClick={() => onPrint(other)}>
      {other === "a4" ? <FileText className="size-4 mr-2" /> : <ReceiptText className="size-4 mr-2" />}
      {other === "a4" ? "Print A4" : "Print 80mm"}
    </Button>
  );
}
