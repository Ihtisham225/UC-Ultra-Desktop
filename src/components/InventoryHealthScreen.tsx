import { businessWords } from "@/lib/business-word";
import { useCallback, useEffect, useState } from "react";
import { useShop } from "@/contexts/ShopContext";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AlertTriangle, CalendarClock, HeartPulse, Scale, Snowflake } from "lucide-react";
import { toast } from "sonner";
import { downloadCsv } from "@/lib/csv";
import { fmtDate } from "@/lib/date-format";
import { formatMoney, formatQty } from "@/lib/format";
import type { InventoryHealth, InventoryHealthApi, LotRow } from "@/lib/inventory-health";
import type { ScreenLink } from "@/lib/screen-link";

/** "in 12 days" / "today" / "14 days ago" — the figure people actually read. */
function whenWords(days: number | null): string {
  if (days === null) return "no expiry";
  if (days === 0) return "today";
  if (days > 0) return `in ${days} day${days === 1 ? "" : "s"}`;
  const past = -days;
  return `${past} day${past === 1 ? "" : "s"} ago`;
}

function LotTable({ rows, currency, expired, Link }: { rows: LotRow[]; currency: string; expired?: boolean; Link: ScreenLink }) {
  return (
    <div className="border rounded-lg overflow-auto">
      <Table cards={false} className="min-w-[760px]">
        <TableHeader>
          <TableRow>
            <TableHead>Product</TableHead>
            <TableHead>Batch</TableHead>
            <TableHead>Expires</TableHead>
            <TableHead className="text-end">Left</TableHead>
            <TableHead className="text-end">Of</TableHead>
            <TableHead className="text-end">Cost</TableHead>
            <TableHead>Bought</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((l) => (
            <TableRow key={l.id}>
              <TableCell className="font-medium">{l.product_name}</TableCell>
              <TableCell className="text-sm text-muted-foreground">{l.batch_no || "—"}</TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  <span>{l.expiry_date ? fmtDate(l.expiry_date) : "—"}</span>
                  <Badge variant={expired ? "destructive" : (l.days_left ?? 99) <= 7 ? "destructive" : "secondary"}>
                    {whenWords(l.days_left)}
                  </Badge>
                </div>
              </TableCell>
              <TableCell className="text-end tabular-nums font-medium">{formatQty(l.remaining_qty)}</TableCell>
              <TableCell className="text-end tabular-nums text-muted-foreground">{formatQty(l.quantity)}</TableCell>
              <TableCell className="text-end tabular-nums">{formatMoney(l.unit_cost * l.remaining_qty, currency)}</TableCell>
              <TableCell className="text-sm text-muted-foreground">
                <Link href={`/purchases?purchase=${l.purchase_id}`} className="hover:underline">
                  {l.reference_number || fmtDate(l.purchased_at)}
                </Link>
                {l.supplier_name ? ` · ${l.supplier_name}` : ""}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/**
 * The four questions a lot ledger answers that one stock number cannot.
 *
 * Dead stock reads the movement ledger, so it works for any shop; the other
 * three need lots, and the page says so rather than showing three empty lists.
 */
export function InventoryHealthScreen({ api, Link }: { api: InventoryHealthApi; Link: ScreenLink }) {
  const { currentShop } = useShop();
  const [data, setData] = useState<InventoryHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("expiring");
  const currency = currentShop?.currency ?? "PKR";
  const tracksLots = !!currentShop?.track_lots;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api.load());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to load inventory health");
    }
    setLoading(false);
  }, [api]);

  useEffect(() => { load(); }, [load]);

  const exportLots = (rows: LotRow[], name: string) => {
    if (rows.length === 0) return toast.error("Nothing to export");
    downloadCsv(`${name}-${new Date().toISOString().slice(0, 10)}`, rows, [
      { header: "Product", value: (r) => r.product_name },
      { header: "Batch", value: (r) => r.batch_no ?? "" },
      { header: "Expires", value: (r) => r.expiry_date ?? "" },
      { header: "Days", value: (r) => (r.days_left === null ? "" : r.days_left) },
      { header: "Left", value: (r) => r.remaining_qty },
      { header: "Bought", value: (r) => r.quantity },
      { header: "Unit cost", value: (r) => r.unit_cost },
      { header: "Reference", value: (r) => r.reference_number ?? "" },
      { header: "Supplier", value: (r) => r.supplier_name ?? "" },
    ]);
  };

  const tile = (label: string, value: string, hint: string, tone: string, Icon: typeof AlertTriangle) => (
    <Card className="p-4 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{label}</span>
        <Icon className={`size-4 ${tone}`} />
      </div>
      <div className="text-2xl font-bold mt-1 tabular-nums">{value}</div>
      <div className="text-xs text-muted-foreground mt-0.5">{hint}</div>
    </Card>
  );

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <header>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <HeartPulse className="size-7 text-primary" /> Inventory Health
        </h1>
        <p className="text-muted-foreground mt-1">
          What is expiring, what has already gone, what has stopped moving, and where the lot
          ledger and the shelf disagree.
        </p>
      </header>

      {!tracksLots && (
        <Card className="p-4 shadow-card border-dashed">
          <p className="text-sm">
            <b>Lots are off for this {businessWords().one}.</b> Turn on <i>Track lots</i> in Settings → {businessWords().tab} and
            every purchase line from then on records its expiry date, batch and what is left of it.
            Until then only <b>Not moving</b> below has anything to say — it reads the movement
            ledger, which is always kept.
          </p>
        </Card>
      )}

      {loading ? (
        <div className="p-12 text-center text-muted-foreground">Loading…</div>
      ) : !data ? null : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {tile("Expiring soon", String(data.expiring.length), `within ${data.expiry_days} days`, "text-amber-500", CalendarClock)}
            {tile("Expired", String(data.expired.length), "still on the shelf", "text-destructive", AlertTriangle)}
            {tile("Not moving", String(data.dead.length), `nothing out in ${data.dead_days} days`, "text-muted-foreground", Snowflake)}
            {tile("Unaccounted", String(data.gaps.length), "stock no lot explains", "text-muted-foreground", Scale)}
          </div>

          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="expiring">Expiring soon</TabsTrigger>
              <TabsTrigger value="expired">Expired</TabsTrigger>
              <TabsTrigger value="dead">Not moving</TabsTrigger>
              <TabsTrigger value="gaps">Unaccounted</TabsTrigger>
            </TabsList>

            <TabsContent value="expiring" className="mt-4 space-y-3">
              {data.expiring.length === 0 ? (
                <Card className="p-10 text-center text-sm text-muted-foreground shadow-card">
                  Nothing expires in the next {data.expiry_days} days.
                </Card>
              ) : (
                <>
                  <div className="flex justify-end">
                    <Button variant="outline" size="sm" onClick={() => exportLots(data.expiring, "expiring-lots")}>Export</Button>
                  </div>
                  <LotTable rows={data.expiring} currency={currency} Link={Link} />
                </>
              )}
            </TabsContent>

            <TabsContent value="expired" className="mt-4 space-y-3">
              {data.expired.length === 0 ? (
                <Card className="p-10 text-center text-sm text-muted-foreground shadow-card">
                  Nothing expired is still in stock.
                </Card>
              ) : (
                <>
                  <p className="text-sm text-muted-foreground">
                    These are still counted as stock. Take them off with a write-off or a stock
                    adjustment once they have actually been thrown away — Inventory Health only
                    reports, it never moves stock on its own.
                  </p>
                  <div className="flex justify-end">
                    <Button variant="outline" size="sm" onClick={() => exportLots(data.expired, "expired-lots")}>Export</Button>
                  </div>
                  <LotTable rows={data.expired} currency={currency} expired Link={Link} />
                </>
              )}
            </TabsContent>

            <TabsContent value="dead" className="mt-4">
              {data.dead.length === 0 ? (
                <Card className="p-10 text-center text-sm text-muted-foreground shadow-card">
                  Everything on the shelf has moved in the last {data.dead_days} days.
                </Card>
              ) : (
                <div className="border rounded-lg overflow-auto">
                  <Table cards={false} className="min-w-[520px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Product</TableHead>
                        <TableHead className="text-end">In stock</TableHead>
                        <TableHead>Last went out</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.dead.map((d) => (
                        <TableRow key={`${d.product_id}-${d.variant_id ?? ""}`}>
                          <TableCell className="font-medium">{d.name}</TableCell>
                          <TableCell className="text-end tabular-nums">{formatQty(d.stock)}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {d.last_out ? `${fmtDate(d.last_out)} · ${d.days_idle} days ago` : "never"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </TabsContent>

            <TabsContent value="gaps" className="mt-4 space-y-3">
              <p className="text-sm text-muted-foreground">
                Stock the lots cannot explain. A <b>positive</b> gap is stock no purchase accounts
                for — an opening balance, a physical count, a batch made in the kitchen, or
                anything bought before lots were switched on. A <b>negative</b> one means the lots
                hold more than the shelf does. Neither is wrong by itself; it is the figure worth
                being able to see.
              </p>
              {data.gaps.length === 0 ? (
                <Card className="p-10 text-center text-sm text-muted-foreground shadow-card">
                  Every unit on the shelf is accounted for by a lot.
                </Card>
              ) : (
                <div className="border rounded-lg overflow-auto">
                  <Table cards={false} className="min-w-[520px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Product</TableHead>
                        <TableHead className="text-end">On the shelf</TableHead>
                        <TableHead className="text-end">In lots</TableHead>
                        <TableHead className="text-end">Gap</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.gaps.map((g) => {
                        const gap = g.stock - g.allocated;
                        return (
                          <TableRow key={`${g.product_id}-${g.variant_id ?? ""}`}>
                            <TableCell className="font-medium">{g.name}</TableCell>
                            <TableCell className="text-end tabular-nums">{formatQty(g.stock)}</TableCell>
                            <TableCell className="text-end tabular-nums">{formatQty(g.allocated)}</TableCell>
                            <TableCell className={`text-end tabular-nums font-medium ${gap < 0 ? "text-destructive" : ""}`}>
                              {gap > 0 ? "+" : ""}{formatQty(gap)}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </>
      )}
    </div>
  );
}
