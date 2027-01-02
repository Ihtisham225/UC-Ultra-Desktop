/**
 * Reports → Suppliers (everything bought from each supplier), Areas (customers
 * and their sales by where they are), Recovery (the sheet a recovery man takes
 * round one area) and Tax (sales and purchase tax).
 *
 * ⚠️ COPIED verbatim to the desktop (minus "use client") — change both.
 */

import { useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CustomerTypeBadge, useCustomerTypeFilter } from "@/components/CustomerType";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CsvColumn } from "@/lib/csv";
import { formatAmount, formatQty } from "@/lib/format";
import { fmtDate } from "@/lib/date-format";
import { areaKey, areaOf, areaOptions, locationText } from "@/lib/party-location";
import { partyNumberLabel } from "@/lib/party-number";
import { Failed, Loading, useReport, type MoreReportProps } from "@/components/reports/MoreReports";
import type { AreaCustomerRow, SupplierPurchaseRow, SupplierPurchasesReport } from "@/lib/more-reports";
import { searchText } from "@/lib/phone";

const r2 = (n: number) => Math.round(n * 100) / 100;
const money2 = (n: number) => n.toFixed(2);
const some = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const NUM = "text-right tabular-nums";

/* ---------- Suppliers ---------- */

const NO_SUPPLIERS: SupplierPurchasesReport = { purchases: [], returns: [], owed_now: {} };

interface SupplierGroup {
  key: string;
  name: string;
  sub: string;
  purchases: SupplierPurchaseRow[];
  products: number;
  total: number;
  paid: number;
  due: number;
  returned: number;
  owedNow: number;
}

interface BoughtProduct {
  key: string;
  name: string;
  unit: string | null;
  quantity: number;
  purchases: number;
  total: number;
  lastCost: number;
  lastDate: string;
}

/** A line of a purchase with the purchase it is on — what the CSV lists. */
type PurchaseLineRow = { p: SupplierPurchaseRow; i: SupplierPurchaseRow["items"][number] };

export function SuppliersReport({ api, ui, fromDate, toDate, fromISO, toISO, formatMoney, cur }: MoreReportProps) {
  const { KPI, Toolbar, Empty } = ui;
  const { data, error, loading } = useReport(
    () => (api.suppliers ? api.suppliers(fromISO, toISO) : Promise.resolve(NO_SUPPLIERS)),
    `${fromISO}|${toISO}`,
  );
  const report = data ?? NO_SUPPLIERS;
  const [q, setQ] = useState("");
  /** The supplier being looked into; null = the list of all of them. */
  const [picked, setPicked] = useState<string | null>(null);
  const m = (n: number) => formatMoney(n, cur);

  const groups = useMemo(() => {
    const map = new Map<string, SupplierGroup>();
    const group = (key: string, name: string): SupplierGroup => {
      const g = map.get(key) ?? {
        key, name, sub: "", purchases: [], products: 0, total: 0, paid: 0, due: 0, returned: 0,
        owedNow: report.owed_now[key] ?? 0,
      };
      map.set(key, g);
      return g;
    };
    for (const p of report.purchases) {
      const g = group(p.party_key, p.party_name);
      g.purchases.push(p);
      g.total = r2(g.total + p.total);
      g.paid = r2(g.paid + p.paid);
      g.due = r2(g.due + p.due);
      if (!g.sub) g.sub = [p.walk_in ? "Walk-in seller" : null, p.party_phone, p.area].filter(Boolean).join(" · ");
    }
    for (const r of report.returns) {
      const g = group(r.party_key, r.party_name);
      g.returned = r2(g.returned + r.amount);
    }
    for (const g of map.values()) g.products = new Set(g.purchases.flatMap((p) => p.items.map((i) => i.product_key))).size;
    return [...map.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }, [report]);

  // Finds a supplier by name or phone — or by something bought from them.
  const shown = useMemo(() => {
    const needle = searchText(q);
    if (!needle) return groups;
    return groups.filter((g) =>
      g.name.toLowerCase().includes(needle) || g.sub.toLowerCase().includes(needle) ||
      g.purchases.some((p) => p.items.some((i) => i.product_name.toLowerCase().includes(needle))));
  }, [groups, q]);

  if (loading) return <Loading />;
  if (error) return <Failed msg={error} />;

  const one = picked ? groups.find((g) => g.key === picked) : undefined;
  if (one) {
    return (
      <OneSupplier
        key={one.key}
        group={one}
        ui={ui}
        m={m}
        filename={`supplier_${one.name.replace(/[^\p{L}\p{N}]+/gu, "_")}_${fromDate}_${toDate}`}
        onBack={() => setPicked(null)}
        onOpen={api.openEntry ? (id) => api.openEntry?.({ sale_id: null, purchase_id: id, debt_id: null }) : undefined}
      />
    );
  }

  const total = (f: (g: SupplierGroup) => number) => r2(shown.reduce((a, g) => a + f(g), 0));
  const columns: CsvColumn<SupplierGroup>[] = [
    { header: "Supplier", value: (g) => g.name },
    { header: "Details", value: (g) => g.sub },
    { header: "Purchases", value: (g) => g.purchases.length },
    { header: "Products", value: (g) => g.products },
    { header: "Total bought", value: (g) => money2(g.total) },
    { header: "Paid at purchase", value: (g) => money2(g.paid) },
    { header: "Not paid at purchase", value: (g) => money2(g.due) },
    { header: "Returned to them", value: (g) => money2(g.returned) },
    { header: "You owe them today", value: (g) => money2(g.owedNow) },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Total bought" value={m(total((g) => g.total))} sub={some(total((g) => g.purchases.length), "purchase")} />
        <KPI label="Suppliers" value={String(shown.length)} />
        <KPI label="Paid at purchase" value={m(total((g) => g.paid))} sub={`${m(total((g) => g.due))} left unpaid then`} />
        <KPI label="Returned to suppliers" value={m(total((g) => g.returned))} />
      </div>
      <Input className="h-9 max-w-sm print:hidden" placeholder="Search supplier or product…" value={q} onChange={(e) => setQ(e.target.value)} />
      <Card className="shadow-card p-4">
        <Toolbar title="Purchases by supplier" rows={shown} columns={columns} filename={`suppliers_${fromDate}_${toDate}`} />
        {shown.length === 0 ? <Empty msg="Nothing bought in this range." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Supplier</TableHead><TableHead className="text-right">Purchases</TableHead><TableHead className="text-right">Products</TableHead>
                <TableHead className="text-right">Total bought</TableHead><TableHead className="text-right">Paid at purchase</TableHead>
                <TableHead className="text-right">Returned</TableHead><TableHead className="text-right">You owe today</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {shown.map((g) => (
                  <TableRow key={g.key} className="cursor-pointer hover:bg-muted/50" onClick={() => setPicked(g.key)}>
                    <TableCell>
                      <button type="button" className="font-medium text-primary text-start">{g.name}</button>
                      {g.sub && <div className="text-xs text-muted-foreground">{g.sub}</div>}
                    </TableCell>
                    <TableCell className={NUM}>{g.purchases.length}</TableCell>
                    <TableCell className={NUM}>{g.products}</TableCell>
                    <TableCell className={`${NUM} font-semibold`}>{m(g.total)}</TableCell>
                    <TableCell className={NUM}>{m(g.paid)}</TableCell>
                    <TableCell className={NUM}>{g.returned > 0 ? m(g.returned) : "—"}</TableCell>
                    <TableCell className={NUM}><Owed n={g.owedNow} m={m} /></TableCell>
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell className="font-semibold">Total</TableCell>
                  <TableCell className={NUM}>{total((g) => g.purchases.length)}</TableCell>
                  <TableCell />
                  <TableCell className={`${NUM} font-bold`}>{m(total((g) => g.total))}</TableCell>
                  <TableCell className={`${NUM} font-semibold`}>{m(total((g) => g.paid))}</TableCell>
                  <TableCell className={`${NUM} font-semibold`}>{m(total((g) => g.returned))}</TableCell>
                  <TableCell className={`${NUM} font-semibold`}><Owed n={total((g) => g.owedNow)} m={m} /></TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Click a supplier to see every product and purchase. Total bought includes purchase tax and expenses. What you owe is today&apos;s ledger balance, whatever the dates above.
        </p>
      </Card>
    </div>
  );
}

/** What the shop owes; a minus balance means the supplier owes the shop. */
function Owed({ n, m }: { n: number; m: (n: number) => string }) {
  if (Math.abs(n) < 0.005) return <>—</>;
  return n > 0 ? <span className="text-destructive">{m(n)}</span> : <span className="text-success">{m(-n)} <span className="text-xs">they owe</span></span>;
}

function OneSupplier({ group: g, ui, m, filename, onBack, onOpen }: {
  group: SupplierGroup;
  ui: MoreReportProps["ui"];
  m: (n: number) => string;
  filename: string;
  onBack: () => void;
  onOpen?: (purchaseId: string) => void;
}) {
  const { KPI, Toolbar, Empty } = ui;

  const products = useMemo(() => {
    const map = new Map<string, BoughtProduct & { on: Set<string> }>();
    for (const p of g.purchases) {
      for (const i of p.items) {
        const cost = i.quantity > 0 ? r2(i.total / i.quantity) : i.unit_cost;
        const row = map.get(i.product_key) ?? {
          key: i.product_key, name: i.product_name, unit: i.unit, quantity: 0, purchases: 0, total: 0, lastCost: cost, lastDate: p.date, on: new Set<string>(),
        };
        row.on.add(p.id);
        row.quantity = Math.round((row.quantity + i.quantity) * 1000) / 1000;
        row.total = r2(row.total + i.total);
        if (p.date > row.lastDate) { row.lastDate = p.date; row.lastCost = cost; row.name = i.product_name; }
        map.set(i.product_key, row);
      }
    }
    return [...map.values()].map((r) => ({ ...r, purchases: r.on.size })).sort((a, b) => b.total - a.total);
  }, [g]);

  const lines = useMemo<PurchaseLineRow[]>(() => g.purchases.flatMap((p) => p.items.map((i) => ({ p, i }))), [g]);
  const avg = (r: BoughtProduct) => (r.quantity > 0 ? r2(r.total / r.quantity) : 0);

  const productCols: CsvColumn<BoughtProduct>[] = [
    { header: "Product", value: (r) => r.name },
    { header: "Quantity", value: (r) => r.quantity },
    { header: "Unit", value: (r) => r.unit ?? "" },
    { header: "Purchases", value: (r) => r.purchases },
    { header: "Average cost", value: (r) => money2(avg(r)) },
    { header: "Last cost", value: (r) => money2(r.lastCost) },
    { header: "Last bought", value: (r) => fmtDate(r.lastDate) },
    { header: "Total", value: (r) => money2(r.total) },
  ];
  const lineCols: CsvColumn<PurchaseLineRow>[] = [
    { header: "Date", value: ({ p }) => fmtDate(p.date) },
    { header: "Purchase", value: ({ p }) => p.ref ?? "" },
    { header: "Product", value: ({ i }) => i.product_name },
    { header: "Quantity", value: ({ i }) => i.quantity },
    { header: "Unit cost", value: ({ i }) => money2(i.unit_cost) },
    { header: "Line total (with tax & expenses)", value: ({ i }) => money2(i.total) },
    { header: "Purchase total", value: ({ p }) => money2(p.total) },
    { header: "Paid", value: ({ p }) => money2(p.paid) },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="outline" className="print:hidden" onClick={onBack}>All suppliers</Button>
        <div>
          <h3 className="text-lg font-bold">{g.name}</h3>
          {g.sub && <div className="text-xs text-muted-foreground">{g.sub}</div>}
        </div>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Total bought" value={m(g.total)} sub={`${some(g.purchases.length, "purchase")} · ${some(g.products, "product")}`} />
        <KPI label="Paid at purchase" value={m(g.paid)} sub={g.due > 0 ? `${m(g.due)} left unpaid then` : "Nothing left unpaid"} />
        <KPI label="Returned to them" value={m(g.returned)} />
        <KPI label={g.owedNow < 0 ? "They owe you today" : "You owe them today"} value={m(Math.abs(g.owedNow))} sub="from the Ledger" />
      </div>

      <Card className="shadow-card p-4">
        <Toolbar title="Products bought" rows={products} columns={productCols} filename={`${filename}_products`} />
        {products.length === 0 ? <Empty msg="No products in this range." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Product</TableHead><TableHead className="text-right">Quantity</TableHead><TableHead className="text-right">Times</TableHead>
                <TableHead className="text-right">Average cost</TableHead><TableHead className="text-right">Last cost</TableHead>
                <TableHead>Last bought</TableHead><TableHead className="text-right">Total</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {products.map((r) => (
                  <TableRow key={r.key}>
                    <TableCell className="font-medium">{r.name}</TableCell>
                    <TableCell className={NUM}>{formatQty(r.quantity)} {r.unit ?? ""}</TableCell>
                    <TableCell className={NUM}>{r.purchases}</TableCell>
                    <TableCell className={NUM}>{m(avg(r))}</TableCell>
                    <TableCell className={NUM}>{m(r.lastCost)}</TableCell>
                    <TableCell className="text-xs whitespace-nowrap">{fmtDate(r.lastDate)}</TableCell>
                    <TableCell className={`${NUM} font-semibold`}>{m(r.total)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>

      <Card className="shadow-card p-4">
        <Toolbar title="Every purchase" rows={lines} columns={lineCols} filename={`${filename}_purchases`} />
        {g.purchases.length === 0 ? <Empty msg="No purchases in this range." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Date</TableHead><TableHead>Purchase</TableHead><TableHead>Products</TableHead>
                <TableHead className="text-right">Total</TableHead><TableHead className="text-right">Paid</TableHead><TableHead className="text-right">Unpaid</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {g.purchases.map((p) => (
                  <TableRow key={p.id} className="align-top">
                    <TableCell className="text-xs whitespace-nowrap">{fmtDate(p.date)}</TableCell>
                    <TableCell className="text-xs">
                      {onOpen
                        ? <button type="button" className="font-mono text-primary hover:underline" onClick={() => onOpen(p.id)}>{p.ref || "Open"}</button>
                        : <span className="font-mono">{p.ref ?? "—"}</span>}
                    </TableCell>
                    <TableCell className="text-xs">
                      {p.items.map((i) => (
                        <div key={i.id}>{i.product_name} <span className="text-muted-foreground">· {formatQty(i.quantity)} × {m(i.unit_cost)}</span></div>
                      ))}
                      {(p.tax > 0 || p.expenses > 0) && (
                        <div className="text-muted-foreground">
                          {[p.tax > 0 ? `Tax ${m(p.tax)}` : null, p.expenses > 0 ? `Expenses ${m(p.expenses)}` : null].filter(Boolean).join(" · ")}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className={`${NUM} font-semibold`}>{m(p.total)}</TableCell>
                    <TableCell className={NUM}>{m(p.paid)}</TableCell>
                    <TableCell className={NUM}>{p.due > 0 ? m(p.due) : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
}

/* ---------- Areas ---------- */

const NO_AREAS: AreaCustomerRow[] = [];
const NO_ADDRESS = "";

interface AreaGroup {
  key: string;
  label: string;
  people: AreaCustomerRow[];
  buyers: number;
  bills: number;
  sales: number;
  paid: number;
  returned: number;
  owedNow: number;
}

export function AreasReport({ api, ui, fromDate, toDate, fromISO, toISO, formatMoney, cur }: MoreReportProps) {
  const { KPI, Toolbar, Empty } = ui;
  const { data, error, loading } = useReport(
    () => (api.areas ? api.areas(fromISO, toISO) : Promise.resolve(NO_AREAS)),
    `${fromISO}|${toISO}`,
  );
  const people = useCustomerTypeFilter();
  const rows = useMemo(() => (data ?? NO_AREAS).filter((r) => people.matchParty(r.id)), [data, people]);
  const [picked, setPicked] = useState<string | null>(null);
  const m = (n: number) => formatMoney(n, cur);

  const groups = useMemo(() => {
    const labels = new Map(areaOptions(rows).map((a) => [a.key, a.label]));
    const map = new Map<string, AreaGroup>();
    for (const r of rows) {
      const key = areaKey(areaOf(r)) || NO_ADDRESS;
      const g = map.get(key) ?? {
        key, label: labels.get(key) ?? "No area yet", people: [], buyers: 0, bills: 0, sales: 0, paid: 0, returned: 0, owedNow: 0,
      };
      g.people.push(r);
      if (r.bills > 0) g.buyers += 1;
      g.bills += r.bills;
      g.sales = r2(g.sales + r.sales);
      g.paid = r2(g.paid + r.paid);
      g.returned = r2(g.returned + r.returned);
      g.owedNow = r2(g.owedNow + r.owed_now);
      map.set(key, g);
    }
    for (const g of map.values()) g.people.sort((a, b) => b.sales - a.sales || a.name.localeCompare(b.name));
    // "No area yet" always last: it isn't a place.
    return [...map.values()].sort((a, b) => Number(a.key === NO_ADDRESS) - Number(b.key === NO_ADDRESS) || b.sales - a.sales || b.people.length - a.people.length);
  }, [rows]);

  if (loading) return <Loading />;
  if (error) return <Failed msg={error} />;

  const one = picked === null ? undefined : groups.find((g) => g.key === picked);
  const inView = one ? [one] : groups;
  const total = (f: (g: AreaGroup) => number) => r2(inView.reduce((a, g) => a + f(g), 0));

  const areaCols: CsvColumn<AreaGroup>[] = [
    { header: "Area", value: (g) => g.label },
    { header: "Customers", value: (g) => g.people.length },
    { header: "Bought in period", value: (g) => g.buyers },
    { header: "Bills", value: (g) => g.bills },
    { header: "Sales", value: (g) => money2(g.sales) },
    { header: "Paid on the bill", value: (g) => money2(g.paid) },
    { header: "Returned", value: (g) => money2(g.returned) },
    { header: "They owe today", value: (g) => money2(g.owedNow) },
  ];
  const peopleCols: CsvColumn<AreaCustomerRow>[] = [
    { header: "Customer", value: (r) => r.name },
    { header: "Phone", value: (r) => r.phone ?? "" },
    { header: "Area", value: (r) => locationText(r) },
    { header: "Bills", value: (r) => r.bills },
    { header: "Sales", value: (r) => money2(r.sales) },
    { header: "Paid on the bill", value: (r) => money2(r.paid) },
    { header: "Returned", value: (r) => money2(r.returned) },
    { header: "They owe today", value: (r) => money2(r.owed_now) },
  ];
  const owes = (n: number) =>
    Math.abs(n) < 0.005 ? "—" : n > 0 ? <span className="text-warning">{m(n)}</span> : <span className="text-info">{m(-n)} <span className="text-xs">you owe</span></span>;

  const head = (first: string, second: string) => (
    <TableHeader><TableRow>
      <TableHead>{first}</TableHead><TableHead className="text-right">{second}</TableHead>
      <TableHead className="text-right">Sales</TableHead><TableHead className="text-right">Paid on the bill</TableHead>
      <TableHead className="text-right">Returned</TableHead><TableHead className="text-right">They owe today</TableHead>
    </TableRow></TableHeader>
  );
  const figures = (r: { sales: number; paid: number; returned: number }, owed: number) => (
    <>
      <TableCell className={`${NUM} font-semibold`}>{m(r.sales)}</TableCell>
      <TableCell className={NUM}>{m(r.paid)}</TableCell>
      <TableCell className={NUM}>{r.returned > 0 ? m(r.returned) : "—"}</TableCell>
      <TableCell className={NUM}>{owes(owed)}</TableCell>
    </>
  );

  return (
    <div className="space-y-4">
      {one && (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="outline" className="print:hidden" onClick={() => setPicked(null)}>All areas</Button>
          <h3 className="text-lg font-bold">{one.label}</h3>
        </div>
      )}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Sales" value={m(total((g) => g.sales))} sub={some(total((g) => g.bills), "bill")} />
        <KPI label="Customers" value={String(total((g) => g.people.length))} sub={`${total((g) => g.buyers)} bought in this period`} />
        {one
          ? <KPI label="Returned" value={m(one.returned)} />
          : <KPI label="Areas" value={String(groups.filter((g) => g.key !== NO_ADDRESS).length)} />}
        <KPI label="They owe today" value={m(total((g) => g.owedNow))} sub="from the Ledger" />
      </div>
      <Card className="shadow-card p-4">
        {one
          ? <Toolbar title={`Customers in ${one.label}`} rows={one.people} columns={peopleCols} filename={`area_${one.label.replace(/[^\p{L}\p{N}]+/gu, "_")}_${fromDate}_${toDate}`} />
          : <Toolbar title="Customers by area" rows={groups} columns={areaCols} filename={`areas_${fromDate}_${toDate}`} />}
        {groups.length === 0 ? <Empty msg="No customers yet." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              {one ? head("Customer", "Bills") : head("Area", "Customers")}
              <TableBody>
                {one
                  ? one.people.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>
                        <div className="font-medium">{r.name}<CustomerTypeBadge partyId={r.id} className="ms-1.5" /></div>
                        <div className="text-xs text-muted-foreground">{[r.phone, r.address].filter(Boolean).join(" · ")}</div>
                      </TableCell>
                      <TableCell className={NUM}>{r.bills}</TableCell>
                      {figures(r, r.owed_now)}
                    </TableRow>
                  ))
                  : groups.map((g) => (
                    <TableRow key={g.key} className="cursor-pointer hover:bg-muted/50" onClick={() => setPicked(g.key)}>
                      <TableCell><button type="button" className="font-medium text-primary text-start">{g.label}</button></TableCell>
                      <TableCell className={NUM}>{g.people.length}</TableCell>
                      {figures(g, g.owedNow)}
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          {one ? "" : "Click an area to see its customers. "}
          Customers are grouped by the Area on their record. Walk-in sales have no customer, so they are not here.
        </p>
      </Card>
    </div>
  );
}

/* ---------- Recovery sheet ---------- */

const EXPENSE_LINES = ["Fuel expenses", "Food expenses", "Supply TA/DA", "Order expenses", "Other expenses"];
const NOTES = ["5000", "1000", "500", "100", "50", "20", "10"];

/**
 * The sheet a recovery man takes on his round: every customer in one area who
 * still owes, with where they are and their mobile, what they owe, an empty column to
 * write what they paid, and the last date to recover it (the earliest due date
 * on their open bills). Below it, empty boxes for his expenses and the cash he
 * brings back. Laid out on the paper sheet shops already use (no CNIC column).
 */
export function RecoveryReport({ api, ui, cur, fromISO, toISO }: MoreReportProps) {
  const { Toolbar, Empty } = ui;
  const { data, error, loading } = useReport(
    () => (api.areas ? api.areas(fromISO, toISO) : Promise.resolve(NO_AREAS)),
    `${fromISO}|${toISO}`,
  );
  const [area, setArea] = useState<string>("");
  const types = useCustomerTypeFilter();
  const rows = useMemo(() => (data ?? NO_AREAS).filter((r) => types.matchParty(r.id)), [data, types]);
  const owing = useMemo(() => rows.filter((r) => r.owed_now > 0.005), [rows]);
  const areas = useMemo(() => areaOptions(owing), [owing]);

  if (loading) return <Loading />;
  if (error) return <Failed msg={error} />;

  const people = owing
    .filter((r) => !area || (areaKey(areaOf(r)) || NO_ADDRESS) === area)
    .sort((a, b) => locationText(a).localeCompare(locationText(b)) || a.name.localeCompare(b.name));
  const total = r2(people.reduce((a, r) => a + r.owed_now, 0));
  const areaLabel = area === NO_ADDRESS ? "No area yet" : areas.find((a) => a.key === area)?.label ?? "All areas";
  const today = fmtDate(new Date());
  // The area is written at the top of the sheet, so a row under it only needs
  // the address: every line saved is a customer more on the page.
  const place = (r: AreaCustomerRow) => (area && area !== NO_ADDRESS && r.address ? r.address : locationText(r)) || "—";
  const cols: CsvColumn<AreaCustomerRow>[] = [
    { header: "S.No", value: (r) => people.indexOf(r) + 1 },
    { header: "Customer ID", value: (r) => r.party_number ?? "" },
    { header: "Customer", value: (r) => r.name },
    { header: "Area", value: (r) => locationText(r) },
    { header: "Mobile", value: (r) => r.phone ?? "" },
    { header: "Total amount", value: (r) => money2(r.owed_now) },
    { header: "Received amount", value: () => "" },
    { header: "Recovery last date", value: (r) => (r.due_date ? fmtDate(r.due_date) : "") },
  ];
  const box = "border border-foreground/60 px-2 py-1.5";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <span className="text-sm font-medium">Area</span>
        <select
          className="h-9 rounded-md border bg-background px-2 text-sm"
          value={area}
          onChange={(e) => setArea(e.target.value)}
          aria-label="Area"
        >
          <option value="">All areas ({owing.length})</option>
          {areas.map((a) => <option key={a.key} value={a.key}>{a.label} ({a.count})</option>)}
          {owing.some((r) => !areaKey(areaOf(r))) && <option value={NO_ADDRESS}>No area yet</option>}
        </select>
        <span className="text-xs text-muted-foreground">Only customers who owe today. The last date is the earliest due date on their unpaid bills.</span>
      </div>
      <Card className="recovery-sheet shadow-card p-4">
        <Toolbar title="Recovery sheet" rows={people} columns={cols} filename={`recovery_${areaLabel.replace(/[^\p{L}\p{N}]+/gu, "_")}`} />
        <div className="mt-2 flex flex-wrap justify-between gap-2 text-sm">
          <span><span className="text-muted-foreground">Area:</span> <b>{areaLabel}</b></span>
          <span><span className="text-muted-foreground">Recovery by:</span> ____________________</span>
          <span><span className="text-muted-foreground">Printed:</span> {today}</span>
        </div>
        {people.length === 0 ? <Empty msg="Nobody in this area owes anything." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead className="w-10">No</TableHead>
                <TableHead className="w-16">ID</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Area</TableHead>
                <TableHead>Mobile</TableHead>
                <TableHead className="text-right">Amount ({cur})</TableHead>
                <TableHead className="w-24">Received</TableHead>
                <TableHead className="w-24">Last date</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {people.map((r, i) => (
                  <TableRow key={r.id}>
                    <TableCell className="tabular-nums">{i + 1}</TableCell>
                    <TableCell className="tabular-nums">{partyNumberLabel(r.party_number)}</TableCell>
                    <TableCell className="font-medium">{r.name}<CustomerTypeBadge partyId={r.id} className="ms-1.5 print:hidden" /></TableCell>
                    <TableCell>{place(r)}</TableCell>
                    <TableCell className="tabular-nums">{r.phone ?? ""}</TableCell>
                    <TableCell className={`${NUM} font-semibold`}>{formatAmount(r.owed_now, cur)}</TableCell>
                    <TableCell className="border-l" />
                    <TableCell className="border-l tabular-nums">{r.due_date ? fmtDate(r.due_date) : ""}</TableCell>
                  </TableRow>
                ))}
                <TableRow className="font-bold">
                  <TableCell colSpan={5} className="text-right">Total amount</TableCell>
                  <TableCell className={NUM}>{formatAmount(total, cur)}</TableCell>
                  <TableCell className="border-l" />
                  <TableCell className="border-l" />
                </TableRow>
              </TableBody>
            </Table>
          </div>
        )}
        <div className="mt-6 print:mt-2 grid grid-cols-2 gap-8 text-sm break-inside-avoid">
          <table className="w-full max-w-xs border-collapse self-start">
            <tbody>
              <tr><td className={`${box} text-center font-semibold`} colSpan={2}>Expenses</td></tr>
              {EXPENSE_LINES.map((l) => <tr key={l}><td className={box}>{l}</td><td className={`${box} w-28`} /></tr>)}
              <tr><td className={`${box} font-semibold`}>Total</td><td className={box} /></tr>
            </tbody>
          </table>
          <table className="w-full max-w-xs border-collapse self-start justify-self-end">
            <tbody>
              {NOTES.map((n) => <tr key={n}><td className={`${box} text-right w-16`}>{n}</td><td className={`${box} text-center w-8`}>×</td><td className={box} /></tr>)}
              <tr><td className={`${box} font-semibold`} colSpan={2}>Bank cheque</td><td className={box} /></tr>
              <tr><td className={`${box} font-semibold`} colSpan={2}>Total cash</td><td className={`${box} w-28`} /></tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ---------- Tax ---------- */

interface TaxMonth {
  period: string;
  bills: number;
  sales: number;
  salesTax: number;
  purchases: number;
  bought: number;
  purchaseTax: number;
}

/** Sales tax collected and purchase tax paid, month by month, with the difference. */
export function TaxReportView({ sales, purchases, ui, formatMoney, cur, filename }: {
  sales: { date: string; tax: number; total: number }[];
  purchases: { date: string; tax: number; total: number }[];
  ui: MoreReportProps["ui"];
  formatMoney: MoreReportProps["formatMoney"];
  cur: string;
  filename: string;
}) {
  const { KPI, Toolbar, Empty } = ui;
  const m = (n: number) => formatMoney(n, cur);

  const months = useMemo(() => {
    const map = new Map<string, TaxMonth>();
    const month = (iso: string) => {
      const d = new Date(iso);
      const period = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const g = map.get(period) ?? { period, bills: 0, sales: 0, salesTax: 0, purchases: 0, bought: 0, purchaseTax: 0 };
      map.set(period, g);
      return g;
    };
    for (const s of sales) {
      const g = month(s.date);
      g.bills += 1;
      // What the tax was charged on: the bill after discounts, before the tax.
      g.sales = r2(g.sales + s.total - s.tax);
      g.salesTax = r2(g.salesTax + s.tax);
    }
    for (const p of purchases) {
      const g = month(p.date);
      g.purchases += 1;
      g.bought = r2(g.bought + p.total - p.tax);
      g.purchaseTax = r2(g.purchaseTax + p.tax);
    }
    return [...map.values()].sort((a, b) => b.period.localeCompare(a.period));
  }, [sales, purchases]);

  const total = (f: (g: TaxMonth) => number) => r2(months.reduce((a, g) => a + f(g), 0));
  const collected = total((g) => g.salesTax);
  const paid = total((g) => g.purchaseTax);
  const net = r2(collected - paid);

  const columns: CsvColumn<TaxMonth>[] = [
    { header: "Period", value: (g) => g.period },
    { header: "Bills", value: (g) => g.bills },
    { header: "Sales before tax", value: (g) => money2(g.sales) },
    { header: "Sales tax collected", value: (g) => money2(g.salesTax) },
    { header: "Purchases", value: (g) => g.purchases },
    { header: "Purchases before tax", value: (g) => money2(g.bought) },
    { header: "Purchase tax paid", value: (g) => money2(g.purchaseTax) },
    { header: "Difference", value: (g) => money2(g.salesTax - g.purchaseTax) },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Sales tax collected" value={m(collected)} sub={`on ${m(total((g) => g.sales))} of sales`} />
        <KPI label="Purchase tax paid" value={m(paid)} sub={`on ${m(total((g) => g.bought))} of purchases`} />
        <KPI label="Difference" value={m(net)} sub={net >= 0 ? "Collected more than you paid" : "Paid more than you collected"} />
        <KPI label="Bills · purchases" value={`${total((g) => g.bills)} · ${total((g) => g.purchases)}`} />
      </div>
      <Card className="shadow-card p-4">
        <Toolbar title="Tax by month" rows={months} columns={columns} filename={filename} />
        {months.length === 0 ? <Empty msg="No sales or purchases in this range." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader><TableRow>
                <TableHead>Period</TableHead>
                <TableHead className="text-right">Sales before tax</TableHead><TableHead className="text-right">Sales tax</TableHead>
                <TableHead className="text-right">Purchases before tax</TableHead><TableHead className="text-right">Purchase tax</TableHead>
                <TableHead className="text-right">Difference</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {months.map((g) => (
                  <TableRow key={g.period}>
                    <TableCell className="font-medium">{g.period}</TableCell>
                    <TableCell className={NUM}>{m(g.sales)}</TableCell>
                    <TableCell className={`${NUM} font-semibold`}>{m(g.salesTax)}</TableCell>
                    <TableCell className={NUM}>{m(g.bought)}</TableCell>
                    <TableCell className={`${NUM} font-semibold`}>{m(g.purchaseTax)}</TableCell>
                    <TableCell className={`${NUM} font-semibold`}>{m(r2(g.salesTax - g.purchaseTax))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </div>
  );
}
