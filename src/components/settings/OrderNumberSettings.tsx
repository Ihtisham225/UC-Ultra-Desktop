/**
 * Settings → Shop → Numbering: the order-number prefix and the next number,
 * which a shop sets ONCE. Saving asks first and then locks them, because a
 * counter moved later hands out numbers that are already on customers' bills.
 * The server refuses a change too (lockOrderNumbersAction). ⚠️ COPIED verbatim
 * to the desktop; each app passes its own save.
 */
import { useState } from "react";
import { toast } from "sonner";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export interface OrderNumberShop {
  receipt_prefix?: string | null;
  receipt_next_number?: number | null;
  receipt_numbering_locked?: boolean;
}

/** `next: null` = carry on from wherever the counter is. */
export interface OrderNumberInput { prefix: string; next: number | null }

export function OrderNumberSettings({ shop, onSave, disabled = false }: {
  shop: OrderNumberShop;
  onSave: (input: OrderNumberInput) => Promise<{ ok: boolean; error?: string }>;
  disabled?: boolean;
}) {
  const savedPrefix = shop.receipt_prefix ?? "";
  const savedNext = shop.receipt_next_number ?? 1;
  const [prefix, setPrefix] = useState(savedPrefix);
  const [next, setNext] = useState(String(savedNext));
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  if (shop.receipt_numbering_locked) {
    return (
      <div className="rounded-lg border p-3 space-y-1.5">
        <Label className="flex items-center gap-1.5"><Lock className="size-3.5 text-muted-foreground" /> Order numbers</Label>
        <p className="text-sm">
          Next bill will be <b>{`${savedPrefix}${savedNext}`}</b>.
        </p>
        <p className="text-xs text-muted-foreground">
          These were set for good, so the prefix and the count can&apos;t be changed. Bills keep counting up by themselves.
        </p>
      </div>
    );
  }

  const number = /^\d{1,8}$/.test(next.trim()) ? parseInt(next, 10) : 0;
  const example = `${prefix.trim()}${number}`;

  const save = async () => {
    setBusy(true);
    const res = await onSave({
      prefix: prefix.trim(),
      // Untouched: bills rung up since this page opened have moved the counter
      // on, and sending the old figure back would hand out their numbers again.
      next: number === savedNext ? null : number,
    }).catch((e: unknown) => ({ ok: false, error: e instanceof Error ? e.message : undefined }));
    setBusy(false);
    setAsking(false);
    if (!res.ok) { toast.error(res.error || "Couldn't save the order numbers"); return; }
    toast.success("Order numbers set and locked");
  };

  return (
    <div className="rounded-lg border p-3 space-y-3">
      <div>
        <Label>Order numbers</Label>
        <p className="text-xs text-muted-foreground mt-0.5">
          Bills count up from the next number. Set it to carry on from where your old book stopped. The
          prefix is optional: leave it empty for plain numbers like 200, 201, 202. You can set these once;
          after that they are locked.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 max-w-md">
        <div className="space-y-1.5">
          <Label className="text-xs" htmlFor="order-prefix">Prefix (optional)</Label>
          <Input id="order-prefix" value={prefix} maxLength={12} onChange={(e) => setPrefix(e.target.value)} placeholder="none" disabled={disabled || busy} />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs" htmlFor="order-next">Next number</Label>
          <Input id="order-next" type="number" min="1" step="1" inputMode="numeric" value={next} onChange={(e) => setNext(e.target.value)} placeholder="1" disabled={disabled || busy} />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {!disabled && (
          <Button type="button" variant="outline" size="sm" disabled={busy || number < 1} onClick={() => setAsking(true)}>
            <Lock className="size-3.5 me-1.5" /> Set and lock
          </Button>
        )}
        <p className="text-[11px] text-muted-foreground">
          {(number !== savedNext || prefix.trim() !== savedPrefix) && number > 0 && (
            <span className="text-warning font-medium">Not saved yet. </span>
          )}
          {number < 1 ? "Type the next number, 1 or higher." : <>Next bill will be <b>{example}</b>.</>}
        </p>
      </div>

      <AlertDialog open={asking} onOpenChange={(o) => { if (!busy) setAsking(o); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Lock the order numbers?</AlertDialogTitle>
            <AlertDialogDescription>
              The next bill will be <b>{example}</b> and bills count up from there. You won&apos;t be able to
              change the prefix or the number afterwards.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Go back</AlertDialogCancel>
            <AlertDialogAction disabled={busy} onClick={(e) => { e.preventDefault(); void save(); }}>Set and lock</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
