import { useEffect, useRef, useState } from "react";
import { ChevronLeft, NotebookPen, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { fmtDate, fmtTime } from "@/lib/date-format";
import { formatQty } from "@/lib/format";
import {
  openQuantity, VISIT_ITEM_KINDS, VISIT_KIND_LABEL,
  type CounterOrderDto, type VisitItemDto, type VisitItemKind,
} from "@/lib/visits";

export interface OrderPick { item: VisitItemDto; quantity: number }

/** Which part of an order this counter bills. Per computer: the lab's till is always the lab's. */
type Counter = "all" | VisitItemKind;
const KEY = "ucu.orderCounter";
const COUNTERS: { value: Counter; label: string }[] = [
  { value: "all", label: "Everything" },
  ...VISIT_ITEM_KINDS.map((k) => ({ value: k as Counter, label: VISIT_KIND_LABEL[k] })),
];
function savedCounter(): Counter {
  try {
    const v = localStorage.getItem(KEY);
    return COUNTERS.some((c) => c.value === v) ? (v as Counter) : "all";
  } catch { return "all"; }
}

/**
 * The doctor's orders at a counter: find one by number or patient, tick what is
 * given now, and put it on the till. What isn't given stays on the order.
 *
 * Mount it when it opens. ⚠️ COPIED verbatim to the desktop.
 */
export function DoctorOrdersDialog({ initial, load, stockOf, allowShort, onPick, onClose }: {
  /** An order number already typed in the till's search, or "". */
  initial: string;
  load: (q: string) => Promise<CounterOrderDto[]>;
  /** What the till has of it: a figure, null when it holds no stock, undefined when the till doesn't sell it. */
  stockOf: (productId: string, variantId: string | null) => number | null | undefined;
  /** The store sells below zero. */
  allowShort: boolean;
  onPick: (order: CounterOrderDto, picks: OrderPick[]) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState(initial);
  const [orders, setOrders] = useState<CounterOrderDto[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [counter, setCounter] = useState<Counter>(savedCounter);
  const [order, setOrder] = useState<CounterOrderDto | null>(null);
  /** Line id → what is typed; absent = not ticked. */
  const [give, setGive] = useState<Record<string, string>>({});
  const run = useRef(0);

  const inCounter = (i: VisitItemDto) => counter === "all" || i.kind === counter;
  const waiting = (o: CounterOrderDto) => o.items.filter((i) => inCounter(i) && openQuantity(i) > 0);

  const canGive = (i: VisitItemDto): number => {
    const stock = i.product_id ? stockOf(i.product_id, i.variant_id) : undefined;
    if (stock === undefined) return 0;
    const open = openQuantity(i);
    return stock === null || allowShort ? open : Math.max(0, Math.min(open, stock));
  };
  const show = (o: CounterOrderDto) => {
    setOrder(o);
    setGive(Object.fromEntries(waiting(o).filter((i) => canGive(i) > 0).map((i) => [i.id, String(canGive(i))])));
  };

  useEffect(() => {
    const mine = ++run.current;
    const t = setTimeout(async () => {
      try {
        const found = await load(q.trim());
        if (mine !== run.current) return;
        setOrders(found);
        setProblem(null);
        // A number typed in the till's search opens its order straight away.
        if (q === initial && initial && found.length === 1) show(found[0]);
      } catch (e) {
        if (mine === run.current) setProblem(e instanceof Error ? e.message : "Could not load the orders.");
      }
    }, q && q !== initial ? 250 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- searches as `q` changes
  }, [q]);

  const chooseCounter = (c: Counter) => {
    setCounter(c);
    try { localStorage.setItem(KEY, c); } catch { /* private window */ }
  };

  const list = (orders ?? []).filter((o) => q.trim() || waiting(o).length > 0);
  const picks: OrderPick[] = order
    ? order.items.flatMap((item) => (Number(give[item.id]) > 0 ? [{ item, quantity: Number(give[item.id]) }] : []))
    : [];
  const over = picks.find((p) => p.quantity > openQuantity(p.item));

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[85vh] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {order ? (
              <Button type="button" variant="ghost" size="icon" className="size-7" onClick={() => setOrder(null)} aria-label="Back to the orders"><ChevronLeft className="size-4 rtl:rotate-180" /></Button>
            ) : <NotebookPen className="size-5 text-primary" />}
            {order ? `Order ${order.number}` : "Doctor's orders"}
          </DialogTitle>
          <DialogDescription>
            {order
              ? [order.patient.name, order.patient.mr_no, [order.patient.age, order.patient.gender].filter(Boolean).join(" / "), order.patient.phone, order.doctor_name].filter(Boolean).join(" · ")
              : "Find the patient's order and put it on the till."}
          </DialogDescription>
        </DialogHeader>

        {!order ? (
          <>
            <div className="relative">
              <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input autoFocus className="ps-9" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find an order"
                placeholder="Order number, name, phone or MR number"
                onKeyDown={(e) => { if (e.key === "Enter" && list[0]) { e.preventDefault(); show(list[0]); } }} />
            </div>
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="This counter gives">
              <span className="me-1 text-xs text-muted-foreground">This counter gives</span>
              {COUNTERS.map((c) => (
                <Button key={c.value} type="button" size="sm" className="h-7" aria-pressed={counter === c.value}
                  variant={counter === c.value ? "secondary" : "ghost"} onClick={() => chooseCounter(c.value)}>{c.label}</Button>
              ))}
            </div>
            <div className="min-h-40 flex-1 overflow-y-auto rounded-lg border">
              {problem ? <p className="p-8 text-center text-sm text-muted-foreground">{problem}</p>
              : orders === null ? <p className="p-8 text-center text-sm text-muted-foreground">Loading…</p>
              : list.length === 0 ? <p className="p-8 text-center text-sm text-muted-foreground">{q.trim() ? "No open order matches that." : "Nothing is waiting from the last three days."}</p>
              : (
                <ul className="divide-y">
                  {list.map((o) => {
                    const w = waiting(o);
                    return (
                      <li key={o.id}>
                        <button type="button" className="flex w-full items-start gap-3 p-3 text-start hover:bg-muted/50" onClick={() => show(o)}>
                          <span className="w-16 shrink-0 font-bold tabular-nums">{o.number}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-medium">{o.patient.name}
                              <span className="ms-2 text-xs font-normal text-muted-foreground">{[o.patient.mr_no, o.patient.phone].filter(Boolean).join(" · ")}</span></span>
                            <span className="block text-sm text-muted-foreground">{w.length ? w.map((i) => i.name).join(", ") : "Nothing left to give here"}</span>
                          </span>
                          <span className="shrink-0 text-xs text-muted-foreground">{fmtDate(o.created_at)}<br />{fmtTime(o.created_at)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </>
        ) : (
          <>
            <ul className="flex-1 divide-y overflow-y-auto rounded-lg border">
              {order.items.map((i) => {
                const open = openQuantity(i);
                const stock = i.product_id ? stockOf(i.product_id, i.variant_id) : undefined;
                const can = canGive(i);
                const on = i.id in give;
                const why = !i.product_id ? "The patient gets this outside"
                  : open === 0 ? `Billed${i.quantity !== 1 ? ` · ${formatQty(i.given)}` : ""}`
                  : stock === undefined ? "Not sold at this till"
                  : can === 0 ? "Out of stock"
                  : null;
                return (
                  <li key={i.id} className={`flex items-center gap-3 p-3 ${why ? "opacity-60" : ""}`}>
                    <Checkbox checked={on} disabled={!!why} aria-label={`Give ${i.name}`}
                      onCheckedChange={(v) => setGive((g) => {
                        if (v) return { ...g, [i.id]: String(can) };
                        const next = { ...g };
                        delete next[i.id];
                        return next;
                      })} />
                    <div className="min-w-0 flex-1 text-sm">
                      <div className="font-medium">{i.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {[i.dose, i.days ? `${i.days} days` : null, i.instructions].filter(Boolean).join(" · ")}
                      </div>
                      {why ? <div className="text-xs">{why}</div> : (
                        <div className="text-xs text-muted-foreground">
                          {i.given > 0 && `${formatQty(i.given)} of ${formatQty(i.quantity)} given. `}
                          {stock != null && stock < open && <span className="text-destructive">Only {formatQty(Math.max(0, stock))} in stock.</span>}
                        </div>
                      )}
                    </div>
                    {!why && i.kind !== "test" && (
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Input className="h-8 w-20 text-end" inputMode="decimal" aria-label={`How many of ${i.name}`} disabled={!on}
                          value={give[i.id] ?? ""} onChange={(e) => setGive((g) => ({ ...g, [i.id]: e.target.value.replace(/[^\d.]/g, "") }))} />
                        of {formatQty(open)}{i.unit ? ` ${i.unit}` : ""}
                      </div>
                    )}
                    {!why && i.kind === "test" && <Badge variant="outline">Test</Badge>}
                  </li>
                );
              })}
              {order.items.length === 0 && <li className="p-8 text-center text-sm text-muted-foreground">The doctor hasn&apos;t ordered anything for this counter.</li>}
            </ul>
            <p className="text-xs text-muted-foreground">
              {VISIT_ITEM_KINDS.filter((k) => order.hidden[k]).map((k) => `${order.hidden[k]} more under ${VISIT_KIND_LABEL[k].toLowerCase()}, for another counter. `)}
              {order.bills.length > 0 && `Bills so far: ${order.bills.join(", ")}. `}
              {over ? <span className="text-destructive">That is more {over.item.name} than the order has left.</span> : "What you don't give stays on the order."}
            </p>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button disabled={!picks.length || !!over} onClick={() => onPick(order, picks)}>Put on the till</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
