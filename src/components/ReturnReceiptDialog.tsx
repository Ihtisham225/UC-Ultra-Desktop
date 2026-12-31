import { useEffect } from "react";
import { toast } from "sonner";
import { MessageCircle, Printer, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/format";
import { OtherPaperButton } from "@/components/OtherPaperButton";
import { printReceipt } from "@/lib/print-receipt";
import type { ReceiptPaperSize } from "@/lib/receipt-paper";
import { openWhatsApp } from "@/lib/whatsapp-open";
import { buildReturnMessage, buildReturnPrintHtml, balanceAfterLabel, refundedVia, returnSlipBalance, returnSlipLedger, slipCustomerRows, slipLogo, slipOptions, type ReturnSlip } from "@/lib/return-receipt";
import { matchPosShortcut } from "@/lib/pos-shortcuts";
import { fmtDateTime } from "@/lib/date-format";
import { PrintShopHeading } from "@/components/PrintShopHeading";

/**
 * The return's receipt — opened straight after a return is taken, the way the
 * sale receipt opens after checkout, with the same Print and WhatsApp choices
 * (and the same Ctrl/Cmd+P).
 */
export function ReturnReceiptDialog({ slip, onClose }: { slip: ReturnSlip | null; onClose: () => void }) {
  const date = slip ? fmtDateTime(slip.created_at) : "";

  const print = (paper?: ReceiptPaperSize) => {
    if (!slip) return;
    void printReceipt("return", buildReturnPrintHtml(slip, formatMoney, date), paper)
      .catch((e) => toast.error(e instanceof Error ? e.message : "Could not print"));
  };
  const sendWhatsApp = () => {
    if (!slip) return;
    if (!slip.customer?.phone) return toast.error("This bill has no customer phone number");
    if (!openWhatsApp(slip.customer.phone, buildReturnMessage(slip, formatMoney, date))) {
      return toast.error("That phone number doesn't look like a WhatsApp number");
    }
  };

  useEffect(() => {
    if (!slip) return;
    const onKey = (e: KeyboardEvent) => {
      const hit = matchPosShortcut(e);
      if (hit !== "print" && hit !== "whatsapp") return;
      e.preventDefault();
      e.stopPropagation();
      if (hit === "print") print();
      else sendWhatsApp();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  return (
    <Dialog open={!!slip} onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-enter-chain="off" className="sm:max-w-xl bg-white text-black">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-black">
            <Undo2 className="size-5" /> Return {slip?.return_number}
          </DialogTitle>
        </DialogHeader>
        {slip && <ReturnSlipPaper slip={slip} />}
        <DialogFooter className="gap-2 sm:gap-2 sm:flex-wrap sm:space-x-0">
          {slip?.customer?.phone && (
            <Button variant="outline" onClick={sendWhatsApp} className="border-gray-300 bg-white text-gray-900 hover:bg-gray-100">
              <MessageCircle className="size-4 mr-2" /> WhatsApp
            </Button>
          )}
          <Button variant="outline" onClick={() => print()} className="border-gray-300 bg-white text-gray-900 hover:bg-gray-100">
            <Printer className="size-4 mr-2" /> Print
          </Button>
          <OtherPaperButton kind="return" onPrint={print} className="border-gray-300 bg-white text-gray-900 hover:bg-gray-100" />
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The slip as it reads on screen — the receipt dialog and the live preview in
 * Settings → Receipt draw the same paper, so the preview shows what prints.
 */
export function ReturnSlipPaper({ slip }: { slip: ReturnSlip }) {
  const date = fmtDateTime(slip.created_at);
  const cur = slip.shop.currency;
  const o = slipOptions(slip);
  const logo = slipLogo(slip);
  return (
    <div className="font-mono text-xs border border-gray-200 rounded-md p-3 space-y-2 max-h-[55vh] overflow-y-auto bg-white text-black">
      <PrintShopHeading name={slip.shop.name} ownLogo={logo} logoClassName="mx-auto mb-1.5 block max-h-[22mm] max-w-[48mm] object-contain">
        <div className="text-center font-bold text-sm">{slip.shop.name}</div>
      </PrintShopHeading>
      <div className="text-center">RETURN RECEIPT</div>
      {slip.return_number && <div className="flex justify-between"><span>Return</span><span>{slip.return_number}</span></div>}
      <div className="flex justify-between"><span>Date</span><span>{date}</span></div>
      {slip.sale_receipt_number && (
        <div className="flex justify-between"><span>Against bill</span><span>{slip.sale_receipt_number}</span></div>
      )}
      {slipCustomerRows(slip).map((f, i) => (
        <div key={i} className="flex justify-between gap-2"><span className="shrink-0">{f.label}</span><span className="text-right break-words">{f.value}</span></div>
      ))}
      <div className="border-t border-gray-300" />
      {slip.items.map((i, idx) => (
        <div key={idx} className="flex justify-between gap-2">
          <span className="truncate">{Number(i.quantity.toFixed(3))} × {i.product_name}</span>
          <span className="tabular-nums shrink-0">{formatMoney(i.line_total, cur)}</span>
        </div>
      ))}
      <div className="border-t border-gray-300" />
      {slip.deduction > 0 && (
        <>
          <div className="flex justify-between"><span>Items</span><span>{formatMoney(slip.items_total, cur)}</span></div>
          <div className="flex justify-between"><span>Deduction</span><span>-{formatMoney(slip.deduction, cur)}</span></div>
        </>
      )}
      <div className="flex justify-between font-bold text-sm"><span>REFUNDED</span><span>{formatMoney(slip.total_refund, cur)}</span></div>
      <div className="flex justify-between"><span>Via</span><span>{refundedVia(slip)}</span></div>
      {(() => {
        const led = returnSlipLedger(slip);
        if (led) {
          const after = balanceAfterLabel(led.after);
          return (
            <div className="border-t border-gray-300 pt-2 space-y-1">
              <div className="flex justify-between"><span>Previous balance</span><span>{formatMoney(led.previous, cur)}</span></div>
              <div className="flex justify-between font-bold"><span>{after.label}</span><span>{formatMoney(after.amount, cur)}</span></div>
            </div>
          );
        }
        const owed = returnSlipBalance(slip);
        return owed !== null ? (
          <div className="flex justify-between border-t border-gray-300 pt-2">
            <span>Previous balance</span><span>{formatMoney(owed, cur)}</span>
          </div>
        ) : null;
      })()}
      {o.show_reason && slip.reason && <div>Reason: {slip.reason}</div>}
      {o.show_notes && slip.notes && <div>Note: {slip.notes}</div>}
      {slip.shop.receipt_footer && <div className="border-t border-gray-300 pt-2 text-center whitespace-pre-line">{slip.shop.receipt_footer}</div>}
    </div>
  );
}
