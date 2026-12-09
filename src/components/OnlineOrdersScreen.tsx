"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ShoppingBag, RefreshCw, Phone, MessageCircle, MapPin, Check, X, Truck, PackageCheck, Banknote,
  AlertTriangle, Loader2, Receipt, CloudOff, Bike,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { AccountPicker } from "@/components/AccountPicker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fmtDateTime } from "@/lib/date-format";
import { cn } from "@/lib/utils";
import {
  ONLINE_ORDER_LABEL,
  ONLINE_ORDER_TONE,
  acceptedTotal,
  orderTotal,
  addressLine,
  awaitingPayment,
  linesSummary,
  orderActions,
  round2,
  trimQty,
  type OnlineOrderDto,
} from "@/lib/online-order";

/**
 * Online orders (Phase 3): orders from the shop's Zapzetta store, accepted into
 * a bill, dispatched, delivered, cash collected.
 *
 * ⚠️ COPIED VERBATIM into the desktop (`src/components/OnlineOrdersScreen.tsx`).
 * Each app passes its own `api` (server actions on the web, rpc() on the
 * terminal) and says how to open a bill; nothing else differs.
 */

type Res<T = object> = ({ ok: true } & T) | { ok: false; error?: string };

export interface OnlineOrdersApi {
  list: (filter: "open" | "done" | "all") => Promise<OnlineOrderDto[]>;
  accept: (id: string, lines: { id: string; quantity: number }[]) => Promise<Res<{ receipt_number?: string }>>;
  reject: (id: string, reason: string) => Promise<Res>;
  dispatch: (id: string, tracking: string | null) => Promise<Res>;
  deliver: (id: string, accountId: string | null) => Promise<Res<{ collected?: number }>>;
  collect: (id: string, accountId: string) => Promise<Res<{ collected?: number }>>;
  /** Open the bill an order became (Sales → receipt). */
  openBill: (saleId: string) => void;
  /** Told after any change, so a nav badge can follow at once. */
  onChanged?: () => void;
  /** Staff mode: the shop's delivery riders, and giving an order to one (null = take it back). */
  riders?: () => Promise<{ user_id: string; name: string }[]>;
  assignRider?: (id: string, riderUserId: string | null) => Promise<Res>;
}

const fail = (r: Res<object>) => (r as { error?: string }).error ?? "Something went wrong.";

export function OnlineOrdersScreen({ api, currency }: { api: OnlineOrdersApi; currency: string }) {
  const [filter, setFilter] = useState<"open" | "done" | "all">("open");
  const [orders, setOrders] = useState<OnlineOrderDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setOrders(await api.list(filter));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load the orders.");
    }
  }, [api, filter]);

  // Loads when the filter changes. Deferred a tick, so no state is set while
  // the effect itself runs — the one shape both apps' lint rules accept.
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);
  // New orders arrive from the website at any time; keep the list fresh while open.
  useEffect(() => {
    const t = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 30_000);
    return () => clearInterval(t);
  }, [load]);

  const [riders, setRiders] = useState<{ user_id: string; name: string }[]>([]);
  useEffect(() => {
    if (!api.riders) return;
    let live = true;
    api.riders().then((r) => { if (live) setRiders(r); }, () => {});
    return () => { live = false; };
  }, [api]);

  const open = orders?.find((o) => o.id === openId) ?? null;
  const changed = async () => { await load(); api.onChanged?.(); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><ShoppingBag className="size-6 text-primary" /> Online orders</h1>
          <p className="text-sm text-muted-foreground">Orders from your online store. Accepting one makes a bill, takes the stock and puts it on the customer&apos;s khata until the cash is collected.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border p-0.5 text-sm" role="tablist">
            {(["open", "done", "all"] as const).map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                onClick={() => setFilter(f)}
                className={cn("px-3 py-1 rounded-md", filter === f ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
              >
                {f === "open" ? "Open" : f === "done" ? "Done" : "All"}
              </button>
            ))}
          </div>
          <Button variant="outline" size="icon" onClick={() => void load()} aria-label="Refresh"><RefreshCw className="size-4" /></Button>
        </div>
      </div>

      {error && !orders ? (
        <Card><CardContent className="py-6 text-sm text-muted-foreground flex items-start gap-2"><CloudOff className="size-4 mt-0.5" />Online orders need a connection. {error}</CardContent></Card>
      ) : !orders ? (
        <Card><CardContent className="py-6 text-sm text-muted-foreground flex items-center gap-2"><Loader2 className="size-4 animate-spin" /> Loading…</CardContent></Card>
      ) : orders.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">
          {filter === "open" ? "No orders waiting. New ones ring on your phone and show here." : "No orders here yet."}
        </CardContent></Card>
      ) : (
        <div className="grid gap-3">
          {orders.map((o) => (
            <button key={o.id} type="button" onClick={() => setOpenId(o.id)} className="text-start">
              <Card className={cn("hover:border-primary/60 transition-colors", o.status === "new" && "border-amber-400")}>
                <CardContent className="p-4 flex flex-wrap items-start gap-x-6 gap-y-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">#{o.ref}</span>
                      <span className={cn("text-[11px] font-semibold rounded-full px-2 py-0.5", ONLINE_ORDER_TONE[o.status])}>{ONLINE_ORDER_LABEL[o.status]}</span>
                      {awaitingPayment(o) && <span className="text-[11px] rounded-full px-2 py-0.5 border">Waiting for online payment</span>}
                      {o.cancel_requested && <span className="text-[11px] rounded-full px-2 py-0.5 bg-destructive text-destructive-foreground">Customer cancelled</span>}
                      {o.status_unsent && <span className="text-[11px] rounded-full px-2 py-0.5 border border-amber-400 text-amber-700 dark:text-amber-300">Not sent to the store yet</span>}
                      {o.rider_name && <span className="text-[11px] rounded-full px-2 py-0.5 border inline-flex items-center gap-1"><Bike className="size-3" /> {o.rider_name}</span>}
                    </div>
                    <div className="mt-1 text-sm">{o.customer_name}{o.customer_phone ? ` · ${o.customer_phone}` : ""}</div>
                    <div className="text-xs text-muted-foreground truncate">{addressLine(o.address)}</div>
                    <div className="text-xs text-muted-foreground mt-1">{linesSummary(o.lines)}</div>
                  </div>
                  <div className="text-end">
                    <div className="font-semibold">{currency} {orderTotal(o).toLocaleString()}</div>
                    <div className="text-xs text-muted-foreground">{fmtDateTime(o.placed_at)}</div>
                    {o.receipt_number && <div className="text-xs text-muted-foreground">Bill {o.receipt_number}</div>}
                  </div>
                </CardContent>
              </Card>
            </button>
          ))}
        </div>
      )}

      {open && <OrderDialog key={open.id + open.status} order={open} currency={currency} api={api} riders={riders} onClose={() => setOpenId(null)} onChanged={changed} />}
    </div>
  );
}

function OrderDialog({
  order: o, currency, api, riders, onClose, onChanged,
}: { order: OnlineOrderDto; currency: string; api: OnlineOrdersApi; riders: { user_id: string; name: string }[]; onClose: () => void; onChanged: () => Promise<void> }) {
  const can = orderActions(o);
  const [qty, setQty] = useState<Record<string, string>>(() =>
    Object.fromEntries(o.lines.map((l) => [l.id, trimQty(l.accepted_quantity ?? l.quantity)])),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [mode, setMode] = useState<null | "reject" | "dispatch" | "deliver" | "collect">(null);
  const [reason, setReason] = useState("");
  const [tracking, setTracking] = useState(o.tracking_number ?? "");
  const [collectNow, setCollectNow] = useState(true);
  const [accountId, setAccountId] = useState<string | null>(null);

  const supplied = useMemo(() => o.lines.map((l) => {
    const n = Number(qty[l.id]);
    return { id: l.id, quantity: Number.isFinite(n) ? Math.min(Math.max(n, 0), l.quantity) : 0, unit_price: l.unit_price };
  }), [o.lines, qty]);
  const total = can.accept ? acceptedTotal(supplied, o.shipping) : orderTotal(o);
  const trimmed = can.accept && supplied.some((s, i) => s.quantity !== o.lines[i].quantity);

  const run = async (key: string, fn: () => Promise<Res<object>>, done: string) => {
    setBusy(key);
    try {
      const r = await fn();
      if (!r.ok) return void toast.error(fail(r));
      toast.success(done);
      setMode(null);
      await onChanged();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  };

  const phoneDigits = (o.customer_phone ?? "").replace(/\D/g, "").replace(/^0(?=3)/, "92");

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            Order #{o.ref}
            <span className={cn("text-[11px] font-semibold rounded-full px-2 py-0.5", ONLINE_ORDER_TONE[o.status])}>{ONLINE_ORDER_LABEL[o.status]}</span>
          </DialogTitle>
          <DialogDescription>Placed {fmtDateTime(o.placed_at)}{o.payment_method ? ` · ${o.payment_method}` : ""}</DialogDescription>
        </DialogHeader>

        {o.cancel_requested && (
          <p className="text-sm rounded-md border border-destructive/50 bg-destructive/10 p-3 flex gap-2">
            <AlertTriangle className="size-4 shrink-0 mt-0.5 text-destructive" />
            <span>The customer cancelled after you accepted it{o.reason ? ` (“${o.reason}”)` : ""}. If you won&apos;t deliver, void bill {o.receipt_number ?? ""} in Sales, then reject the order here.</span>
          </p>
        )}
        {o.status_error && o.status_unsent && (
          <p className="text-xs rounded-md border border-amber-400 p-2 text-amber-800 dark:text-amber-200">
            Not sent to the store yet — the customer hasn&apos;t been told. It is retried automatically. ({o.status_error})
          </p>
        )}

        <div className="grid sm:grid-cols-2 gap-3 text-sm">
          <div className="rounded-lg border p-3 space-y-1">
            <div className="font-medium">{o.customer_name}</div>
            {o.customer_phone && <div className="text-muted-foreground">{o.customer_phone}</div>}
            {o.customer_email && <div className="text-muted-foreground break-all">{o.customer_email}</div>}
            <div className="flex gap-2 pt-1">
              {o.customer_phone && (
                <Button size="sm" variant="outline" asChild><a href={`tel:${o.customer_phone}`}><Phone className="size-3.5 me-1" /> Call</a></Button>
              )}
              {phoneDigits.length >= 10 && (
                <Button size="sm" variant="outline" asChild>
                  <a href={`https://wa.me/${phoneDigits}`} target="_blank" rel="noreferrer"><MessageCircle className="size-3.5 me-1" /> WhatsApp</a>
                </Button>
              )}
            </div>
          </div>
          <div className="rounded-lg border p-3 space-y-1">
            <div className="flex items-start gap-1.5"><MapPin className="size-4 shrink-0 mt-0.5 text-muted-foreground" /><span>{addressLine(o.address) || "No address given"}</span></div>
            {o.shipping_method && <div className="text-muted-foreground">{o.shipping_method}</div>}
            {o.notes && <div className="text-muted-foreground italic">“{o.notes}”</div>}
            {o.tracking_number && <div className="text-muted-foreground">Tracking: {o.tracking_number}</div>}
            {(o.rider_name || (can.assign && api.assignRider && riders.length > 0)) && (
              <div className="pt-1 space-y-1">
                <div className="text-muted-foreground flex items-center gap-1.5"><Bike className="size-3.5" /> Rider</div>
                {can.assign && api.assignRider && riders.length > 0 ? (
                  <Select
                    value={o.rider_id ?? "__none"}
                    disabled={busy !== null}
                    onValueChange={(v) => run("assign", () => api.assignRider!(o.id, v === "__none" ? null : v), v === "__none" ? "Taken back from the rider" : "Given to the rider")}
                  >
                    <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__none">No rider</SelectItem>
                      {riders.map((r) => <SelectItem key={r.user_id} value={r.user_id}>{r.name}</SelectItem>)}
                      {o.rider_id && !riders.some((r) => r.user_id === o.rider_id) && <SelectItem value={o.rider_id}>{o.rider_name ?? "Former rider"}</SelectItem>}
                    </SelectContent>
                  </Select>
                ) : (
                  <div>{o.rider_name}</div>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-lg border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs text-muted-foreground">
              <tr><th className="text-start p-2">Item</th><th className="text-end p-2">Ordered</th><th className="text-end p-2">{can.accept ? "Supply" : "Supplied"}</th><th className="text-end p-2">Price</th></tr>
            </thead>
            <tbody>
              {o.lines.map((l) => (
                <tr key={l.id} className="border-t">
                  <td className="p-2">
                    {l.name}{l.variant_name ? <span className="text-muted-foreground"> ({l.variant_name})</span> : null}
                    {!l.product_id && <div className="text-[11px] text-destructive">Not one of your products — set to 0 to drop it</div>}
                  </td>
                  <td className="p-2 text-end tabular-nums">{trimQty(l.quantity)}{l.unit ? ` ${l.unit}` : ""}</td>
                  <td className="p-2 text-end">
                    {can.accept ? (
                      <Input
                        inputMode="decimal"
                        className="h-8 w-20 ms-auto text-end"
                        value={qty[l.id] ?? ""}
                        onChange={(e) => setQty((q) => ({ ...q, [l.id]: e.target.value.replace(/[^\d.]/g, "") }))}
                        aria-label={`Quantity to supply of ${l.name}`}
                      />
                    ) : (
                      <span className="tabular-nums">{l.accepted_quantity === null ? "—" : trimQty(l.accepted_quantity)}</span>
                    )}
                  </td>
                  <td className="p-2 text-end tabular-nums">{currency} {l.unit_price.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t text-sm">
              {o.shipping > 0 && (
                <tr><td className="p-2 text-muted-foreground" colSpan={3}>Delivery</td><td className="p-2 text-end tabular-nums">{currency} {o.shipping.toLocaleString()}</td></tr>
              )}
              <tr className="font-semibold">
                <td className="p-2" colSpan={3}>{trimmed ? "Total for what you supply" : "Total"}</td>
                <td className="p-2 text-end tabular-nums">{currency} {round2(total).toLocaleString()}</td>
              </tr>
              {o.balance_due !== null && (
                <tr><td className="p-2 text-muted-foreground" colSpan={3}>Still to collect</td><td className="p-2 text-end tabular-nums">{currency} {o.balance_due.toLocaleString()}</td></tr>
              )}
            </tfoot>
          </table>
        </div>

        {o.reason && !o.cancel_requested && <p className="text-sm text-muted-foreground">Reason: {o.reason}</p>}

        {mode === "reject" && (
          <div className="space-y-1.5">
            <Label htmlFor="rejectReason">Why? The customer is told.</Label>
            <Textarea id="rejectReason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Out of stock / we don't deliver to that area" rows={2} autoFocus />
          </div>
        )}
        {mode === "dispatch" && (
          <div className="space-y-1.5">
            <Label htmlFor="tracking">Tracking number (optional)</Label>
            <Input id="tracking" value={tracking} onChange={(e) => setTracking(e.target.value)} placeholder="Courier tracking or rider's name" autoFocus />
          </div>
        )}
        {(mode === "deliver" || mode === "collect") && (
          <div className="space-y-3">
            {mode === "deliver" && can.collect && (
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={collectNow} onCheckedChange={setCollectNow} /> Cash collected ({currency} {(o.balance_due ?? 0).toLocaleString()})
              </label>
            )}
            {(mode === "collect" || (collectNow && can.collect)) && (
              <AccountPicker value={accountId} onChange={setAccountId} label="Cash went into" />
            )}
          </div>
        )}

        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          <div className="flex gap-2">
            {o.sale_id && (
              <Button variant="ghost" onClick={() => api.openBill(o.sale_id!)}><Receipt className="size-4 me-1.5" /> Bill {o.receipt_number}</Button>
            )}
          </div>
          <div className="flex flex-wrap gap-2 justify-end">
            {mode === null && (
              <>
                {can.reject && <Button variant="outline" onClick={() => setMode("reject")}><X className="size-4 me-1.5" /> Reject</Button>}
                {can.dispatch && <Button variant="outline" onClick={() => setMode("dispatch")}><Truck className="size-4 me-1.5" /> Dispatched</Button>}
                {can.collect && o.status === "delivered" && <Button variant="outline" onClick={() => setMode("collect")}><Banknote className="size-4 me-1.5" /> Cash collected</Button>}
                {can.deliver && <Button onClick={() => { setCollectNow(can.collect); setMode("deliver"); }}><PackageCheck className="size-4 me-1.5" /> Delivered</Button>}
                {can.accept && (
                  <Button
                    disabled={busy !== null}
                    onClick={() => run("accept", () => api.accept(o.id, supplied.map((s) => ({ id: s.id, quantity: s.quantity }))), "Order accepted — bill made")}
                  >
                    {busy === "accept" ? <Loader2 className="size-4 me-1.5 animate-spin" /> : <Check className="size-4 me-1.5" />} Accept
                  </Button>
                )}
              </>
            )}
            {mode !== null && <Button variant="ghost" onClick={() => setMode(null)}>Back</Button>}
            {mode === "reject" && (
              <Button variant="destructive" disabled={busy !== null || !reason.trim()} onClick={() => run("reject", () => api.reject(o.id, reason), "Order rejected")}>
                {busy === "reject" && <Loader2 className="size-4 me-1.5 animate-spin" />} Reject order
              </Button>
            )}
            {mode === "dispatch" && (
              <Button disabled={busy !== null} onClick={() => run("dispatch", () => api.dispatch(o.id, tracking.trim() || null), "Marked dispatched")}>
                {busy === "dispatch" && <Loader2 className="size-4 me-1.5 animate-spin" />} Mark dispatched
              </Button>
            )}
            {mode === "deliver" && (
              <Button
                disabled={busy !== null || (collectNow && can.collect && !accountId)}
                onClick={() => run("deliver", () => api.deliver(o.id, collectNow && can.collect ? accountId : null), "Marked delivered")}
              >
                {busy === "deliver" && <Loader2 className="size-4 me-1.5 animate-spin" />} Mark delivered
              </Button>
            )}
            {mode === "collect" && (
              <Button disabled={busy !== null || !accountId} onClick={() => run("collect", () => api.collect(o.id, accountId!), "Cash recorded")}>
                {busy === "collect" && <Loader2 className="size-4 me-1.5 animate-spin" />} Record cash
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
