import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { SearchSelect } from "@/components/SearchSelect";
import { formatQty } from "@/lib/format";
import type { TillUse } from "@/lib/used-items";

/**
 * What a procedure used on THIS patient: the list starts from the procedure's
 * own and is changed here — 24 units of botox instead of 20, an extra syringe.
 * Only the bill is changed; the procedure's list stays as it is.
 *
 * Mount it when it opens, so the list starts from the line as it is now.
 *
 * ⚠️ COPIED verbatim to the desktop.
 */
export function UsedItemsDialog({ name, quantity, uses, loadItems, onSave, onClose }: {
  name: string;
  /** How many of the procedure are on the line; the list is for ONE of them. */
  quantity: number;
  uses: TillUse[];
  /** Everything with stock, asked for only when the box is opened. */
  loadItems: () => Promise<TillUse[]>;
  onSave: (uses: TillUse[]) => void;
  onClose: () => void;
}) {
  const [rows, setRows] = useState(() => uses.map((u) => ({ item: u, text: String(u.quantity) })));
  const [items, setItems] = useState<TillUse[] | null>(null);

  useEffect(() => {
    let stale = false;
    loadItems().then((l) => { if (!stale) setItems(l); }).catch(() => { if (!stale) setItems([]); });
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when it opens
  }, []);

  const amount = (text: string) => { const n = parseFloat(text); return Number.isFinite(n) && n > 0 ? n : 0; };
  const save = () => {
    // An amount cleared to nothing means it wasn't used.
    onSave(rows.map((r) => ({ ...r.item, quantity: amount(r.text) })).filter((u) => u.quantity > 0));
    onClose();
  };
  const taken = new Set(rows.map((r) => r.item.product_id));

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Items used: {name}</DialogTitle>
          <DialogDescription>
            {quantity === 1 ? "For this patient." : `For each one of the ${formatQty(quantity)} on this bill.`} These come off stock when the bill is charged.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-1">
          {rows.length === 0 && <p className="text-sm text-muted-foreground">Nothing is taken from stock.</p>}
          {rows.map((r, i) => (
            <div key={r.item.product_id} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium [overflow-wrap:anywhere]">{r.item.name}</div>
                <div className={`text-[11px] ${amount(r.text) * quantity > r.item.stock ? "text-destructive" : "text-muted-foreground"}`}>
                  {formatQty(r.item.stock)} {r.item.unit || ""} in stock
                </div>
              </div>
              <Input
                type="number" step="any" min="0" inputMode="decimal"
                aria-label={`Amount of ${r.item.name} used`}
                className="h-9 w-24 text-end tabular-nums"
                value={r.text}
                onChange={(e) => setRows((l) => l.map((x, n) => (n === i ? { ...x, text: e.target.value } : x)))}
                onFocus={(e) => e.currentTarget.select()}
              />
              <span className="w-14 truncate text-xs text-muted-foreground">{r.item.unit || ""}</span>
              <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={`Remove ${r.item.name}`}
                onClick={() => setRows((l) => l.filter((_, n) => n !== i))}>
                <X className="size-3.5" />
              </Button>
            </div>
          ))}
          <SearchSelect
            value={null}
            onChange={(id) => {
              const item = items?.find((x) => x.product_id === id);
              if (item) setRows((l) => [...l, { item, text: "1" }]);
            }}
            options={(items ?? []).filter((x) => !taken.has(x.product_id)).map((x) => ({ id: x.product_id, label: x.name }))}
            noneLabel={items === null ? "Loading items…" : "Add another item"}
            searchPlaceholder="Search items…"
            disabled={items === null}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
