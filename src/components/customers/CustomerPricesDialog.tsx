
/**
 * A customer's price level, credit limit and own prices.
 * ⚠️ COPIED verbatim to the desktop (minus "use client").
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProductPick } from "@/components/ProductPick";
import { formatMoney } from "@/lib/format";
import type { CustomerPriceSettings, CustomerPricesApi, PricedProduct } from "@/lib/price-levels";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
type Row = Omit<CustomerPriceSettings["prices"][number], "price"> & { price: string };

export function CustomerPricesDialog({ api, customer, currency, onClose }: {
  api: CustomerPricesApi; customer: { id: string; name: string }; currency: string; onClose: () => void;
}) {
  const [products, setProducts] = useState<PricedProduct[] | null>(null);
  const [wholesale, setWholesale] = useState(false);
  const [limit, setLimit] = useState("");
  const [quiet, setQuiet] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    api.load(customer.id).then(({ settings: s, products: list }) => {
      if (!live) return;
      setProducts(list); setWholesale(s.level === "wholesale"); setLimit(s.credit_limit === null ? "" : String(s.credit_limit)); setQuiet(s.no_reminders);
      setRows(s.prices.map((p) => ({ ...p, price: String(p.price) })));
    }).catch((e) => { toast.error(e instanceof Error ? e.message : "Could not load the prices"); onClose(); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per customer
  }, [customer.id]);

  const save = async () => {
    if (rows.some((r) => !(parseFloat(r.price) >= 0))) return void toast.error("Every product in the list needs a price.");
    setBusy(true);
    try {
      const r = await api.save(customer.id, {
        level: wholesale ? "wholesale" : null, credit_limit: limit.trim() === "" ? null : Math.max(0, parseFloat(limit) || 0), no_reminders: quiet,
        prices: rows.map((x) => ({ product_id: x.product_id, variant_id: x.variant_id, price: parseFloat(x.price) })),
      });
      if (!r.ok) return void toast.error(failure(r));
      toast.success("Prices saved");
      onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save the prices"); } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-lg max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Prices and limit for {customer.name}</DialogTitle></DialogHeader>
        {!products ? <div className="py-10 flex justify-center"><Loader2 className="size-5 animate-spin" /></div> : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4"><div><Label htmlFor="cp-wholesale">Wholesale customer</Label><p className="text-xs text-muted-foreground">Pays the wholesale price on products that have one.</p></div><Switch id="cp-wholesale" checked={wholesale} onCheckedChange={setWholesale} /></div>
            <div className="space-y-1.5"><Label htmlFor="cp-limit">Credit limit (empty = none)</Label><Input id="cp-limit" type="number" min="0" step="0.01" value={limit} onChange={(e) => setLimit(e.target.value)} />
              <p className="text-xs text-muted-foreground">The till warns before a bill takes what they owe past this.</p></div>
            <div className="flex items-center justify-between gap-4"><div><Label htmlFor="cp-quiet">No automatic reminders</Label><p className="text-xs text-muted-foreground">Never send this customer a reminder by itself.</p></div><Switch id="cp-quiet" checked={quiet} onCheckedChange={setQuiet} /></div>
            <div className="space-y-2">
              <Label>Their own prices</Label>
              <ProductPick products={products.filter((p) => !rows.some((r) => (r.variant_id ?? r.product_id) === p.key))} detail={(p) => formatMoney(p.price, currency)}
                onPick={(p) => setRows([...rows, { product_id: p.product_id, variant_id: p.variant_id, name: p.name, unit: p.unit, ordinary: p.price, price: String(p.wholesale ?? p.price) }])} />
              {rows.length > 0 && <div className="border rounded-lg divide-y">{rows.map((r, i) => (
                <div key={r.variant_id ?? r.product_id} className="flex items-center gap-2 p-2 text-sm">
                  <span className="flex-1 min-w-0">{r.name}<span className="block text-xs text-muted-foreground">Normal {formatMoney(r.ordinary, currency)}{r.unit ? ` / ${r.unit}` : ""}</span></span>
                  <Input className="w-28 text-end tabular-nums" type="number" min="0" step="0.01" aria-label={`Price of ${r.name}`} value={r.price} onChange={(e) => setRows(rows.map((x, n) => (n === i ? { ...x, price: e.target.value } : x)))} />
                  <Button size="icon" variant="ghost" className="size-8" aria-label={`Remove ${r.name}`} onClick={() => setRows(rows.filter((_, n) => n !== i))}><X className="size-4" /></Button>
                </div>
              ))}</div>}
            </div>
          </div>
        )}
        <DialogFooter><Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={() => void save()} disabled={busy || !products}>{busy && <Loader2 className="size-4 me-1.5 animate-spin" />}Save</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
