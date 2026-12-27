
/**
 * Branch transfers: send stock to another store, receive what they sent.
 * ⚠️ COPIED verbatim to the desktop (minus "use client").
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ArrowDownLeft, ArrowUpRight, Ban, Loader2, PackageCheck, Plus, Printer, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ProductPick } from "@/components/ProductPick";
import { RowActions } from "@/components/RowActions";
import { useConfirm } from "@/components/ConfirmDialog";
import { useAddNew } from "@/hooks/useAddNew";
import { fmtDateTime } from "@/lib/date-format";
import { buildDocHtml, type DocShop } from "@/lib/doc-html";
import { printReceipt } from "@/lib/print-receipt";
import { TRANSFER_STATUS_LABEL, transferDoc, type TransferDto, type TransferForm, type TransferProduct, type TransfersApi } from "@/lib/stock-transfers";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const message = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

export function TransfersScreen({ api, shop, can }: { api: TransfersApi; shop: DocShop; can: { create: boolean; edit: boolean } }) {
  const [list, setList] = useState<TransferDto[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [receiving, setReceiving] = useState<TransferDto | null>(null);
  const { confirm, dialog } = useConfirm();
  const load = useCallback(async () => {
    try { setList(await api.list()); setFailed(null); } catch (e) { setFailed(message(e, "Could not load the transfers")); }
  }, [api]);
  useEffect(() => { void load(); }, [load]);
  useAddNew({ transfer: can.create && (() => setSending(true)) });
  const cancel = async (t: TransferDto) => {
    if (!(await confirm({ title: `Cancel ${t.number}?`, description: "The stock comes back to this store.", confirmLabel: "Cancel transfer" }))) return;
    const r = await api.cancel(t.id).catch((e) => ({ ok: false as const, error: message(e, "Could not cancel it") }));
    if (r.ok) toast.success("Cancelled. The stock is back."); else toast.error(failure(r));
    void load();
  };
  const print = (t: TransferDto) => void printReceipt("order", buildDocHtml(transferDoc(t), shop), "a4");
  return (
    <div className="p-4 md:p-6 space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="me-auto"><h1 className="text-2xl font-bold tracking-tight">Branch transfers</h1><p className="text-sm text-muted-foreground">Stock leaves this store when you send it, and joins the other when they receive it.</p></div>
        {can.create && <Button onClick={() => setSending(true)}><Plus className="size-4 me-1.5" /> Send stock</Button>}
      </div>
      <Card className="shadow-card overflow-hidden">
        {failed ? <p className="p-6 text-sm text-destructive">{failed}</p> : !list ? <div className="py-12 flex justify-center"><Loader2 className="size-5 animate-spin" /></div>
          : !list.length ? <p className="p-10 text-center text-sm text-muted-foreground">Nothing sent or received yet.</p> : (
          <ul className="divide-y">{list.map((t) => {
            const short = t.items.filter((i) => i.received !== null && i.received < i.quantity).length;
            return (
              <li key={t.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                {t.direction === "out" ? <ArrowUpRight className="size-5 text-amber-600 rtl:-scale-x-100" /> : <ArrowDownLeft className="size-5 text-success rtl:-scale-x-100" />}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{t.direction === "out" ? `To ${t.to_name}` : `From ${t.from_name}`}</span><span className="font-mono text-xs text-muted-foreground">{t.number}</span><Badge variant="secondary" className={t.status === "sent" ? "bg-amber-500/10 text-amber-700" : t.status === "received" ? "bg-success/10 text-success" : ""}>{TRANSFER_STATUS_LABEL[t.status]}</Badge>{short > 0 && <Badge variant="destructive">{short} short</Badge>}</div>
                  <div className="text-xs text-muted-foreground">{fmtDateTime(t.created_at)} by {t.sent_name} · {t.items.slice(0, 3).map((i) => `${i.quantity} ${i.name}`).join(", ")}{t.items.length > 3 ? ` and ${t.items.length - 3} more` : ""}</div>
                </div>
                {t.direction === "in" && t.status === "sent" && can.edit && <Button size="sm" onClick={() => setReceiving(t)}><PackageCheck className="size-4 me-1.5" /> Receive</Button>}
                <RowActions actions={[
                  { label: "Print", icon: Printer, onClick: () => print(t) },
                  { label: "Cancel transfer", icon: Ban, onClick: () => void cancel(t), destructive: true, hidden: t.direction !== "out" || t.status !== "sent" || !can.edit },
                ]} />
              </li>
            );
          })}</ul>
        )}
      </Card>
      {sending && <SendDialog api={api} onDone={(t) => { setSending(false); if (t) { void load(); print(t); } }} />}
      {receiving && <ReceiveDialog api={api} transfer={receiving} onDone={(ok) => { setReceiving(null); if (ok) void load(); }} />}
      {dialog}
    </div>
  );
}

function SendDialog({ api, onDone }: { api: TransfersApi; onDone: (t: TransferDto | null) => void }) {
  const [form, setForm] = useState<TransferForm | null>(null);
  const [store, setStore] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<(TransferProduct & { quantity: string })[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.form().then((f) => { setForm(f); const ready = f.stores.filter((s) => s.ready); if (ready.length === 1) setStore(ready[0].id); })
      .catch((e) => { toast.error(message(e, "Could not load the products")); });
  }, [api]);
  const send = async () => {
    if (!store) return void toast.error("Choose the store it goes to.");
    if (!lines.length) return void toast.error("Add at least one product.");
    if (lines.some((l) => !(parseFloat(l.quantity) > 0))) return void toast.error("Every line needs a quantity.");
    setBusy(true);
    try {
      const r = await api.send({ to_shop_id: store, notes, items: lines.map((l) => ({ product_id: l.product_id, variant_id: l.variant_id, quantity: parseFloat(l.quantity) })) });
      if (!r.ok) return void toast.error(failure(r));
      toast.success(`${r.transfer.number} sent`);
      onDone(r.transfer);
    } catch (e) { toast.error(message(e, "Could not send the stock")); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onDone(null); }}>
      <DialogContent className="sm:max-w-2xl max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Send stock</DialogTitle></DialogHeader>
        {!form ? <div className="py-10 flex justify-center"><Loader2 className="size-5 animate-spin" /></div> : !form.stores.length ? <p className="text-sm text-muted-foreground py-4">This store&apos;s owner has no other store to send to.</p> : (
          <div className="space-y-4">
            <div className="space-y-1.5"><Label>To</Label><Select value={store} onValueChange={setStore}><SelectTrigger aria-label="Store it goes to"><SelectValue placeholder="Choose a store" /></SelectTrigger><SelectContent>{form.stores.map((s) => <SelectItem key={s.id} value={s.id} disabled={!s.ready}>{s.name}{s.ready ? "" : " (switch on Branch transfers there first)"}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-2"><Label>Products</Label>
              <ProductPick products={form.products.filter((p) => !lines.some((l) => l.key === p.key))} detail={(p) => `${p.stock} ${p.unit ?? ""}`} onPick={(p) => setLines([...lines, { ...p, quantity: "1" }])} />
              {lines.length > 0 && <div className="border rounded-lg divide-y">{lines.map((l) => (
                <div key={l.key} className="flex items-center gap-2 p-2 text-sm"><span className="flex-1 min-w-0">{l.name}<span className="block text-xs text-muted-foreground">{l.stock} {l.unit} here</span></span>
                  <Input className="w-24 text-end" type="number" min="0" step="any" aria-label={`Quantity of ${l.name}`} value={l.quantity} onChange={(e) => setLines(lines.map((x) => (x.key === l.key ? { ...x, quantity: e.target.value } : x)))} />
                  <Button size="icon" variant="ghost" className="size-8" aria-label={`Remove ${l.name}`} onClick={() => setLines(lines.filter((x) => x.key !== l.key))}><X className="size-4" /></Button></div>
              ))}</div>}
            </div>
            <div className="space-y-1.5"><Label htmlFor="tr-notes">Notes (optional)</Label><Input id="tr-notes" value={notes} maxLength={1000} placeholder="Driver, vehicle…" onChange={(e) => setNotes(e.target.value)} /></div>
          </div>
        )}
        <DialogFooter><Button variant="outline" onClick={() => onDone(null)} disabled={busy}>Close</Button><Button onClick={() => void send()} disabled={busy || !form?.stores.length}>{busy && <Loader2 className="size-4 me-1.5 animate-spin" />}Send and print</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReceiveDialog({ api, transfer, onDone }: { api: TransfersApi; transfer: TransferDto; onDone: (ok: boolean) => void }) {
  const [got, setGot] = useState<Record<string, string>>(Object.fromEntries(transfer.items.map((i) => [i.id, String(i.quantity)])));
  const [busy, setBusy] = useState(false);
  const short = transfer.items.filter((i) => parseFloat(got[i.id]) < i.quantity).length;
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.receive(transfer.id, transfer.items.map((i) => ({ id: i.id, quantity: parseFloat(got[i.id]) })));
      if (!r.ok) return void toast.error(failure(r));
      toast.success("Received. It's in your stock.");
      onDone(true);
    } catch (e) { toast.error(message(e, "Could not receive the stock")); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onDone(false); }}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Receive {transfer.number} from {transfer.from_name}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">Count what arrived. Anything not in your products yet is added.</p>
        <div className="border rounded-lg divide-y">{transfer.items.map((i) => (
          <div key={i.id} className="flex items-center gap-3 p-2 text-sm"><span className="flex-1 min-w-0">{i.name}<span className="block text-xs text-muted-foreground">Sent {i.quantity} {i.unit}</span></span>
            <Input className="w-24 text-end" type="number" min="0" max={i.quantity} step="any" aria-label={`Received ${i.name}`} value={got[i.id]} onChange={(e) => setGot({ ...got, [i.id]: e.target.value })} /></div>
        ))}</div>
        {short > 0 && <p className="text-sm text-destructive">{short} item{short === 1 ? " is" : "s are"} short. What didn&apos;t arrive is in neither store&apos;s stock.</p>}
        <DialogFooter><Button variant="outline" onClick={() => onDone(false)} disabled={busy}>Cancel</Button><Button onClick={() => void save()} disabled={busy}>{busy && <Loader2 className="size-4 me-1.5 animate-spin" />}Add to stock</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
