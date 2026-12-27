/**
 * "Other paper" beside a receipt's Print button: every size and direction this
 * computer does not normally use for that receipt, for the one customer who
 * wants it. The usual choice is in Settings → Receipt → Printer.
 * ⚠️ COPIED verbatim to the desktop.
 */
import { useEffect, useState } from "react";
import { ChevronDown, FileText, ReceiptText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { loadPrintPrefs, PAPER_LABEL, PAPER_SIZES, type ReceiptKind, type ReceiptPaperSize } from "@/lib/receipt-paper";

export function OtherPaperButton({ kind, onPrint, className }: {
  kind: ReceiptKind;
  onPrint: (paper: ReceiptPaperSize) => void;
  className?: string;
}) {
  const [usual, setUsual] = useState<ReceiptPaperSize>("roll");
  useEffect(() => setUsual(loadPrintPrefs().paper[kind]), [kind]);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" className={className}>
          <FileText className="size-4 mr-2" /> Other paper <ChevronDown className="size-4 ml-1" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center">
        {PAPER_SIZES.filter((p) => p !== usual).map((p) => (
          <DropdownMenuItem key={p} onSelect={() => onPrint(p)}>
            {p === "roll" ? <ReceiptText className="size-4 mr-2" /> : <FileText className={`size-4 mr-2 ${p.endsWith("-landscape") ? "rotate-90" : ""}`} />}
            {PAPER_LABEL[p]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
