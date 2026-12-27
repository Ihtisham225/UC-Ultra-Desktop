
/**
 * "Suggest an order": what is running out, one draft order per supplier.
 * ⚠️ COPIED verbatim to the desktop (minus "use client").
 */
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PartySelect } from "@/components/PartySelect";
import { formatMoney } from "@/lib/format";
import { daysLeft, suggestedQty, type ReorderRow } from "@/lib/reorder";
import type { PoSupplierOption, PurchaseOrdersApi } from "@/lib/purchase-orders";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : 0; };

export function SuggestOrderDialog({ api, currency, onClose }: { api: PurchaseOrdersApi; currency: string; onClose: (made: boolean) => void }) {
  const [days, setDays] = useState("30");
  const [cover, setCover] = useState("14");
  const [rows, setRows] = useState<ReorderRow[] | null>(null);
  const [suppliers, setSuppliers] = useState<PoSupplierOption[]>([]);
  /** Typed over the suggestion, and products left out. */
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [off, setOff] = useState<Record<string, boolean>>({});
  /** Who to buy from, for things never bought here. */
  const [unknown, setUnknown] = useState("");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<string[]>([]);
  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "Could not work out an order");
  useEffect(() => {
    let live = true;
    setRows(null);
    api.suggest!(Number(days)).then((r) => { if (live) setRows(r); }).catch((e) => { if (live) { fail(e); setRows([]); } });
    return () => { live = false; };
  }, [api, days]);
  useEffect(() => { api.formData().then((f) => setSuppliers(f.suppliers)).catch(fail); }, [api]);
  const span = Math.min(365, Math.max(1, num(cover) || 1));
  const groups = useMemo(() => {
    const by = new Map<string, { id: string; name: string; rows: (ReorderRow & { suggested: number })[] }>();
    for (const r of rows ?? []) {
      const suggested = suggestedQty(r, span);
      if (!suggested || made.includes(r.supplier_id ?? "")) continue;
      const id = r.supplier_id ?? "";
      const g = by.get(id) ?? { id, name: r.supplier_name ?? "Never bought here", rows: [] };
      g.rows.push({ ...r, suggested }); by.set(id, g);
    }
    return [...by.values()].sort((a, b) => (a.id ? 0 : 1) - (b.id ? 0 : 1) || a.name.localeCompare(b.name));
  }, [rows, span, made]);
  const qty = (r: { key: string; suggested: number }) => (off[r.key] ? 0 : r.key in typed ? num(typed[r.key]) : r.suggested);
  const wanted = groups.map((g) => ({ ...g, rows: g.rows.filter((r) => qty(r) > 0) })).filter((g) => g.rows.length && (g.id || unknown));
  const save = async () => {
    setBusy(true);
    const done: string[] = [];
    try {
      for (const g of wanted) {
        const r = await api.save(null, {
          supplier_id: g.id || unknown, notes: null,
          items: g.rows.map((x) => ({ product_id: x.product_id, variant_id: x.variant_id, product_name: x.name, unit: x.unit, quantity: qty(x), unit_cost: x.unit_cost })),
        });
        if (!r.ok) { toast.error(`${g.name}: ${failure(r)}`); break; }
        done.push(g.id);
      }
    } catch (e) { fail(e); } finally { setBusy(false); }
    // What was made drops off the list, so trying again doesn't order it twice.
    if (done.length < wanted.length) { setMade([...made, ...done]); return; }
    toast.success(`${done.length} purchase order${done.length === 1 ? "" : "s"} made. Check them before sending.`);
    onClose(true);
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(made.length > 0); }}>
      <DialogContent className="sm:max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Suggest an order</DialogTitle></DialogHeader>
        <div className="flex flex-wrap gap-4 items-end">
          <div className="space-y-1.5"><Label>Look at sales of the last</Label><Select value={days} onValueChange={setDays}><SelectTrigger className="w-36" aria-label="Days of sales"><SelectValue /></SelectTrigger><SelectContent>{["7", "14", "30", "60", "90"].map((d) => <SelectItem key={d} value={d}>{d} days</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1.5"><Label htmlFor="so-cover">Order enough for (days)</Label><Input id="so-cover" className="w-32" type="number" min="1" max="365" value={cover} onChange={(e) => setCover(e.target.value)} /></div>
        </div>
        {!rows ? <div className="py-10 flex justify-center"><Loader2 className="size-5 animate-spin" /></div> : !groups.length ? <p className="py-8 text-center text-sm text-muted-foreground">Nothing needs ordering. There is enough for {span} days.</p> : groups.map((g) => (
          <section key={g.id || "none"} className="border rounded-lg overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 bg-muted/50 px-3 py-2"><h3 className="font-medium text-sm me-auto">{g.name}</h3>
              {g.id ? <span className="text-sm tabular-nums">{formatMoney(g.rows.reduce((s, r) => s + qty(r) * r.unit_cost, 0), currency)}</span>
                : <PartySelect className="w-64" value={unknown} onChange={setUnknown} options={suppliers} placeholder="Choose a supplier to order these" emptyLabel="Leave these out" />}</div>
            <ul className="divide-y">{g.rows.map((r) => { const left = daysLeft(r); return (
              <li key={r.key} className="flex items-center gap-3 px-3 py-2 text-sm">
                <Checkbox aria-label={`Order ${r.name}`} checked={!off[r.key]} onCheckedChange={(v) => setOff({ ...off, [r.key]: !v })} />
                <span className="flex-1 min-w-0">{r.name}<span className="block text-xs text-muted-foreground">{r.stock} left{left !== null ? `, about ${left} day${left === 1 ? "" : "s"}` : ""} · {r.used} went out in {r.days} days{r.on_order ? ` · ${r.on_order} on order` : ""}</span></span>
                <Input className="w-24 text-end" type="number" min="0" step="any" disabled={off[r.key]} aria-label={`Order how many ${r.name}`} value={typed[r.key] ?? String(r.suggested)} onChange={(e) => setTyped({ ...typed, [r.key]: e.target.value })} />
                <span className="w-10 text-xs text-muted-foreground truncate">{r.unit}</span>
              </li>
            ); })}</ul>
          </section>
        ))}
        <DialogFooter><Button variant="outline" onClick={() => onClose(made.length > 0)} disabled={busy}>Cancel</Button><Button onClick={() => void save()} disabled={busy || !wanted.length}>{busy && <Loader2 className="size-4 me-1.5 animate-spin" />}Make {wanted.length || ""} order{wanted.length === 1 ? "" : "s"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
