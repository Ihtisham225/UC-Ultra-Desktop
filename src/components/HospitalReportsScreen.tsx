// Reports for a hospital: the statement, every case, and how the work breaks
// down by procedure, consumable, test and who the fee was paid to — plus the
// shop-wide payroll, assets, cash & bank and cheques tabs every store type gets.
import { useCallback, useEffect, useState } from "react";
import { format, subDays } from "date-fns";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  BadgeDollarSign, Building2, ClipboardList, Download, FileBarChart, FlaskConical,
  Landmark, Printer, ShoppingCart, ScrollText, Stethoscope, Syringe, Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { usePermissions } from "@/hooks/usePermissions";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { downloadCsv, type CsvColumn } from "@/lib/csv";
import { DateInput } from "@/components/DateInput";
import { dateFormatOf, fmtDate } from "@/lib/date-format";
import {
  AccountsReportTab, AssetsReport, ChequesReport, PaymentsReport, PayrollReportTab, type MoreReportProps,
} from "@/components/reports/MoreReports";
import type { MoreReportsApi } from "@/lib/more-reports";
import { hospitalNet, type HospitalReports, type HospitalReportsApi } from "@/lib/hospital-reports";

const todayISO = () => format(new Date(), "yyyy-MM-dd");
const daysAgoISO = (n: number) => format(subDays(new Date(), n), "yyyy-MM-dd");
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function KPI({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <Card className="p-4 shadow-card">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-xl font-bold mt-0.5 tabular-nums">{value}</div>
      {sub && <div className="text-[11px] text-muted-foreground mt-0.5">{sub}</div>}
    </Card>
  );
}

/**
 * ⚠️ Module state, set by the screen before it renders its tabs: `Toolbar` is
 * handed to MoreReports as a plain component (`ui`), so it cannot take the api
 * as a prop and cannot call a hook.
 */
let printPage: (filename: string) => Promise<void> | void = () => window.print();

function Toolbar<T>({ title, rows, columns, filename }: {
  title: string; rows: T[]; columns: CsvColumn<T>[]; filename: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2 print:hidden">
      <h3 className="font-semibold">{title}</h3>
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={rows.length === 0} onClick={() => downloadCsv(filename, rows, columns)}>
          <Download className="size-3.5 mr-1.5" />CSV
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() =>
            void Promise.resolve(printPage(filename)).catch((e) =>
              toast.error(e instanceof Error ? e.message : "Could not open the PDF."),
            )
          }
        >
          <Printer className="size-3.5 mr-1.5" />PDF / Print
        </Button>
      </div>
    </div>
  );
}

const Empty = ({ msg }: { msg: string }) => (
  <div className="text-sm text-muted-foreground py-8 text-center">{msg}</div>
);

const moreUi: MoreReportProps["ui"] = { KPI, Toolbar, Empty };

/** Set with `printPage`, for the same reason. */
let moreApi: MoreReportsApi | null = null;

/** A shared server-backed tab, once both dates are whole. */
function ServerReport({ report: Report, range, formatMoney, cur }: {
  report: (p: MoreReportProps) => React.ReactNode;
  range: { from: string; to: string };
  formatMoney: MoreReportProps["formatMoney"];
  cur: string;
}) {
  if (!ISO_DAY.test(range.from) || !ISO_DAY.test(range.to)) return null;
  const fromISO = new Date(`${range.from}T00:00:00`).toISOString();
  const toISO = new Date(`${range.to}T23:59:59.999`).toISOString();
  return <Report api={moreApi!} ui={moreUi} fromDate={range.from} toDate={range.to} fromISO={fromISO} toISO={toISO} formatMoney={formatMoney} cur={cur} />;
}

export function HospitalReportsScreen({ api }: { api: HospitalReportsApi }) {
  moreApi = api.more;
  printPage = api.print;
  const { currentShop } = useShop();
  const perms = usePermissions();
  const formatMoney = useFormatMoney();
  const cur = currentShop?.currency ?? "PKR";
  const df = dateFormatOf(currentShop?.date_format);

  // Dates read after mount, or the server and client render different defaults.
  const [range, setRange] = useState({ from: "", to: "" });
  useEffect(() => { setRange({ from: daysAgoISO(29), to: todayISO() }); }, []);

  const [data, setData] = useState<HospitalReports | null>(null);
  const [loading, setLoading] = useState(true);
  const [allBusy, setAllBusy] = useState(false);

  const load = useCallback(async () => {
    if (!currentShop || !ISO_DAY.test(range.from) || !ISO_DAY.test(range.to)) return;
    setLoading(true);
    try {
      setData(await api.reports(
        range.from, range.to,
        new Date(`${range.from}T00:00:00`).toISOString(),
        new Date(`${range.to}T23:59:59.999`).toISOString(),
      ));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load the reports");
    }
    setLoading(false);
  }, [currentShop, range.from, range.to]);

  useEffect(() => { load(); }, [load]);

  if (!perms.canManageExpenses) {
    return <div className="p-12 text-center text-muted-foreground">You don&apos;t have access to Reports.</div>;
  }
  if (!currentShop) return null;

  const setQuick = (days: number) => setRange({ from: daysAgoISO(days - 1), to: todayISO() });
  const setAll = async () => {
    setAllBusy(true);
    try {
      const first = await api.firstDay();
      const today = todayISO();
      setRange({ from: first && first < today ? first : today, to: today });
    } catch {
      toast.error("Couldn't find the oldest record");
    } finally {
      setAllBusy(false);
    }
  };

  const s = data?.statement;
  const till = data?.till ?? null;
  const net = data ? hospitalNet(data) : 0;
  const money = (v: number) => formatMoney(v, cur);
  const pct = (v: number) => `${v.toFixed(1)}%`;

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <FileBarChart className="size-7 text-primary" />Reports
          </h1>
          <p className="text-muted-foreground mt-1">
            Cases, procedures, consumables and tests, with CSV &amp; print.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-muted-foreground flex flex-col gap-1">
            From
            <DateInput value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className="h-9 w-[170px]" />
          </label>
          <label className="text-xs text-muted-foreground flex flex-col gap-1">
            To
            <DateInput value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className="h-9 w-[170px]" />
          </label>
          <div className="flex gap-1 p-1 bg-muted rounded-lg">
            {[7, 30, 90, 365].map((d) => (
              <Button key={d} size="sm" variant="ghost" onClick={() => setQuick(d)} className="h-7 px-2 text-xs">{d}d</Button>
            ))}
            <Button size="sm" variant="ghost" onClick={setAll} disabled={allBusy} className="h-7 px-2 text-xs">All</Button>
          </div>
        </div>
      </header>

      <Tabs defaultValue="statement" className="space-y-4">
        <TabsList className="flex-wrap h-auto print:hidden">
          <TabsTrigger value="statement"><FileBarChart className="size-3.5 mr-1.5" />Statement</TabsTrigger>
          {till && <TabsTrigger value="till"><ShoppingCart className="size-3.5 mr-1.5" />Till</TabsTrigger>}
          {till && <TabsTrigger value="payments"><Wallet className="size-3.5 mr-1.5" />Payments</TabsTrigger>}
          <TabsTrigger value="cases"><ClipboardList className="size-3.5 mr-1.5" />Cases</TabsTrigger>
          <TabsTrigger value="procedures"><Stethoscope className="size-3.5 mr-1.5" />Procedures</TabsTrigger>
          <TabsTrigger value="consumables"><Syringe className="size-3.5 mr-1.5" />Consumables</TabsTrigger>
          <TabsTrigger value="tests"><FlaskConical className="size-3.5 mr-1.5" />Tests</TabsTrigger>
          <TabsTrigger value="paidout"><Wallet className="size-3.5 mr-1.5" />Paid out</TabsTrigger>
          <TabsTrigger value="payroll"><BadgeDollarSign className="size-3.5 mr-1.5" />Payroll</TabsTrigger>
          <TabsTrigger value="assets"><Building2 className="size-3.5 mr-1.5" />Assets</TabsTrigger>
          <TabsTrigger value="accounts"><Landmark className="size-3.5 mr-1.5" />Cash &amp; bank</TabsTrigger>
          {currentShop.cheques_enabled && (
            <TabsTrigger value="cheques"><ScrollText className="size-3.5 mr-1.5" />Cheques</TabsTrigger>
          )}
        </TabsList>

        {/* ---------------- statement ---------------- */}
        <TabsContent value="statement" className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-4">
            {till
              ? <KPI label="Till sales" value={money(till.pnl.netSales)} sub={`${till.pnl.billCount} bill${till.pnl.billCount === 1 ? "" : "s"}, after returns`} />
              : <KPI label="Cases" value={String(s?.caseCount ?? 0)} sub="discharged in range" />}
            <KPI label="Procedures earned" value={money(s?.procedures ?? 0)} sub={till ? `${s?.caseCount ?? 0} discharged` : "before anything paid out"} />
            <KPI label="Net from cases" value={money(s?.netFromCases ?? 0)} sub={`${pct(s?.margin ?? 0)} of the fee`} />
            <KPI label="Net profit" value={money(net)} sub="after expenses and salaries" />
          </div>
          <Card className="shadow-card p-5">
            {loading || !s ? <Empty msg={loading ? "Loading…" : "No cases in this range."} /> : (
              <div className="max-w-xl space-y-1 text-sm tabular-nums">
                {/* A clinic that discharges nobody has no cases side to show. */}
                {(!till || s.caseCount > 0) && (<>
                <Line label="Procedures earned" value={money(s.procedures)} strong />
                {s.includedCost > 0 && <Line label="Goods included with the procedure (at cost)" value={`− ${money(s.includedCost)}`} muted />}
                {s.additionalCost > 0 && <Line label="Goods added on top (at cost)" value={`− ${money(s.additionalCost)}`} muted />}
                {s.tests > 0 && <Line label="Tests" value={`− ${money(s.tests)}`} muted />}
                {s.doctorCharges > 0 && <Line label="Doctor charges" value={`− ${money(s.doctorCharges)}`} muted />}
                {s.hospitalCharges > 0 && <Line label="Hospital charges" value={`− ${money(s.hospitalCharges)}`} muted />}
                {s.staffCharges > 0 && <Line label="Staff charges" value={`− ${money(s.staffCharges)}`} muted />}
                {s.otherCharges > 0 && <Line label="Other charges" value={`− ${money(s.otherCharges)}`} muted />}
                <Line label="Net from cases" value={money(s.netFromCases)} total danger={s.netFromCases < 0} />
                </>)}
                {till && (
                  <>
                    <div className="pt-2" />
                    <Line label="Till sales" value={money(till.pnl.netSales)} strong />
                    <Line label="What the goods and procedures' items cost" value={`− ${money(till.pnl.cogs)}`} muted />
                    <Line label="Profit at the till" value={money(till.pnl.grossProfit)} total danger={till.pnl.grossProfit < 0} />
                  </>
                )}
                <div className="pt-2" />
                <Line label="Expenses" value={`− ${money(s.expenses)}`} muted />
                {s.payroll > 0 && <Line label="Salaries paid" value={`− ${money(s.payroll)}`} muted />}
                {s.depreciation > 0 && <Line label="Depreciation" value={`− ${money(s.depreciation)}`} muted />}
                {s.assetGain !== 0 && (
                  <Line
                    label={s.assetGain > 0 ? "Gain on equipment sold" : "Loss on equipment"}
                    value={`${s.assetGain > 0 ? "+" : "−"} ${money(Math.abs(s.assetGain))}`}
                    muted
                  />
                )}
                <Line label="Net profit" value={money(net)} total danger={net < 0} />

                {s.consumablesBilled > 0 && (
                  <p className="text-[11px] text-muted-foreground pt-3">
                    Goods added on top were billed at {money(s.consumablesBilled)}. Only their cost is taken off
                    above — a discharge records what the hospital kept, it does not invoice the patient.
                  </p>
                )}
                {s.uncosted.lines > 0 && (
                  <p className="text-[11px] text-muted-foreground pt-2">
                    ⚠️ {s.uncosted.lines} line{s.uncosted.lines === 1 ? "" : "s"} had no cost behind them
                    (never bought through the app, or no batch chosen), so their goods count as free and the net
                    above reads high.
                  </p>
                )}
                {till && till.pnl.uncosted.lines > 0 && (
                  <p className="text-[11px] text-muted-foreground pt-2">
                    ⚠️ {till.pnl.uncosted.lines} line{till.pnl.uncosted.lines === 1 ? "" : "s"} sold at the till had no
                    purchase cost behind them, so the profit at the till reads high.
                  </p>
                )}
                {till && till.pnl.uncostedReturns.lines > 0 && (
                  <p className="text-[11px] text-muted-foreground pt-2">
                    ⚠️ {till.pnl.uncostedReturns.lines} line{till.pnl.uncostedReturns.lines === 1 ? "" : "s"} returned at the till had no
                    purchase cost behind them, so the profit at the till reads low.
                  </p>
                )}
                {s.expensesByCategory.length > 0 && (
                  <div className="pt-4">
                    <div className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold mb-1">
                      Expenses by head
                    </div>
                    {s.expensesByCategory.map((c) => (
                      <div key={c.name} className="flex justify-between gap-4 text-muted-foreground">
                        <span>{c.name}</span><span>{money(c.total)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>
        </TabsContent>

        {/* ---------------- till ---------------- */}
        {till && (
          <TabsContent value="till" className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-4">
              <KPI label="Sales" value={money(till.pnl.netSales)} sub={`${till.pnl.billCount} bill${till.pnl.billCount === 1 ? "" : "s"}, after returns and tax`} />
              <KPI label="Discounts" value={money(till.pnl.discounts)} />
              <KPI label="Cost" value={money(till.pnl.cogs)} />
              <KPI label="Profit" value={money(till.pnl.grossProfit)} sub={`${pct(till.pnl.margin)} of sales`} />
            </div>
            <Toolbar
              title="Sold at the till"
              rows={till.items}
              filename={`till-${range.from}-to-${range.to}`}
              columns={[
                { header: "Item", value: (r) => r.name },
                { header: "Kind", value: (r) => r.kind },
                { header: "Quantity", value: (r) => String(r.quantity) },
                { header: "Sales", value: (r) => String(r.sales) },
                { header: "Cost", value: (r) => String(r.cost) },
                { header: "Profit", value: (r) => String(r.profit) },
              ]}
            />
            <Card className="shadow-card overflow-x-auto">
              {loading ? <Empty msg="Loading…" /> : !till.items.length ? <Empty msg="Nothing sold in this range." /> : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead><TableHead>Kind</TableHead>
                      <TableHead className="text-end">Quantity</TableHead>
                      <TableHead className="text-end">Sales</TableHead>
                      <TableHead className="text-end">Cost</TableHead>
                      <TableHead className="text-end">Profit</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {till.items.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="font-medium">{r.name}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{r.kind}</TableCell>
                        <TableCell className="text-end tabular-nums">{r.quantity}</TableCell>
                        <TableCell className="text-end tabular-nums">{money(r.sales)}</TableCell>
                        <TableCell className="text-end tabular-nums text-muted-foreground">{money(r.cost)}</TableCell>
                        <TableCell className={`text-end tabular-nums font-semibold ${r.profit < 0 ? "text-destructive" : ""}`}>{money(r.profit)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>
            {till.used.length > 0 && (
              <>
                <h3 className="font-semibold pt-2">Used by procedures at the till</h3>
                <Card className="shadow-card overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Item</TableHead>
                        <TableHead className="text-end">Used</TableHead>
                        <TableHead className="text-end">Cost</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {till.used.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="font-medium">{r.name}</TableCell>
                          <TableCell className="text-end tabular-nums">{r.quantity} {r.unit ?? ""}</TableCell>
                          <TableCell className="text-end tabular-nums">{money(r.cost)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Card>
              </>
            )}
            <p className="text-xs text-muted-foreground">
              Sales by item are before any discount on the whole bill, so they can add up to more than the total above.
              Procedures on a discharge are not here; they are under Cases and Procedures.
            </p>
          </TabsContent>
        )}
        {till && (
          <TabsContent value="payments"><ServerReport report={PaymentsReport} range={range} formatMoney={formatMoney} cur={cur} /></TabsContent>
        )}

        {/* ---------------- cases ---------------- */}
        <TabsContent value="cases" className="space-y-3">
          <Toolbar
            title="Every case in range"
            rows={data?.cases ?? []}
            filename={`cases-${range.from}-to-${range.to}`}
            columns={[
              { header: "Case", value: (r) => r.number ?? "" },
              { header: "Date", value: (r) => r.discharged_at.slice(0, 10) },
              { header: "Patient", value: (r) => r.patient_name },
              { header: "Procedures", value: (r) => r.procedures },
              { header: "Earned", value: (r) => String(r.earned) },
              { header: "Goods", value: (r) => String(r.goods) },
              { header: "Tests", value: (r) => String(r.tests) },
              { header: "Charges", value: (r) => String(r.charges) },
              { header: "Net", value: (r) => String(r.net) },
            ]}
          />
          <Card className="shadow-card overflow-x-auto">
            {loading ? <Empty msg="Loading…" /> : !data?.cases.length ? <Empty msg="No cases in this range." /> : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Case</TableHead><TableHead>Patient</TableHead><TableHead>Procedures</TableHead>
                    <TableHead className="text-end">Earned</TableHead>
                    <TableHead className="text-end">Goods</TableHead>
                    <TableHead className="text-end">Tests</TableHead>
                    <TableHead className="text-end">Charges</TableHead>
                    <TableHead className="text-end">Net</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.cases.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>
                        <div className="font-medium">{r.number ?? "—"}</div>
                        <div className="text-xs text-muted-foreground">{fmtDate(r.discharged_at, df)}</div>
                      </TableCell>
                      <TableCell>{r.patient_name}</TableCell>
                      <TableCell className="text-sm">{r.procedures}</TableCell>
                      <TableCell className="text-end tabular-nums">{money(r.earned)}</TableCell>
                      <TableCell className="text-end tabular-nums text-muted-foreground">{money(r.goods)}</TableCell>
                      <TableCell className="text-end tabular-nums text-muted-foreground">{money(r.tests)}</TableCell>
                      <TableCell className="text-end tabular-nums text-muted-foreground">{money(r.charges)}</TableCell>
                      <TableCell className={`text-end tabular-nums font-semibold ${r.net < 0 ? "text-destructive" : ""}`}>
                        {money(r.net)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
          {data?.cases_capped && (
            <p className="text-xs text-muted-foreground">
              Showing the first {data.cases.length} cases. Every figure on the other tabs still covers the whole
              range — narrow the dates to list them all.
            </p>
          )}
        </TabsContent>

        {/* ---------------- procedures ---------------- */}
        <TabsContent value="procedures" className="space-y-3">
          <Toolbar
            title="By procedure"
            rows={data?.procedures ?? []}
            filename={`procedures-${range.from}-to-${range.to}`}
            columns={[
              { header: "Procedure", value: (r) => r.name },
              { header: "Cases", value: (r) => String(r.cases) },
              { header: "Earned", value: (r) => String(r.earned) },
              { header: "Cost", value: (r) => String(r.cost) },
              { header: "Net", value: (r) => String(r.net) },
              { header: "Margin %", value: (r) => r.margin.toFixed(1) },
            ]}
          />
          <Card className="shadow-card overflow-x-auto">
            {loading ? <Empty msg="Loading…" /> : !data?.procedures.length ? <Empty msg="No procedures in this range." /> : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Procedure</TableHead>
                    <TableHead className="text-end">Cases</TableHead>
                    <TableHead className="text-end">Earned</TableHead>
                    <TableHead className="text-end">Cost</TableHead>
                    <TableHead className="text-end">Net</TableHead>
                    <TableHead className="text-end">Margin</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.procedures.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{r.name}</TableCell>
                      <TableCell className="text-end tabular-nums">{r.cases}</TableCell>
                      <TableCell className="text-end tabular-nums">{money(r.earned)}</TableCell>
                      <TableCell className="text-end tabular-nums text-muted-foreground">{money(r.cost)}</TableCell>
                      <TableCell className={`text-end tabular-nums font-semibold ${r.net < 0 ? "text-destructive" : ""}`}>
                        {money(r.net)}
                      </TableCell>
                      <TableCell className="text-end tabular-nums">{pct(r.margin)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
          <p className="text-xs text-muted-foreground">
            A case can carry more than one procedure, and its goods, tests and charges belong to the case. Cost is
            therefore shared between a case&apos;s procedures in proportion to their fees, never counted against each
            of them in full.
            {till && " Procedures billed at the till are on the Till tab."}
          </p>
        </TabsContent>

        {/* ---------------- consumables ---------------- */}
        <TabsContent value="consumables" className="space-y-3">
          <Toolbar
            title="What the cases used"
            rows={data?.consumables ?? []}
            filename={`consumables-${range.from}-to-${range.to}`}
            columns={[
              { header: "Product", value: (r) => r.name },
              { header: "Quantity", value: (r) => String(r.quantity) },
              { header: "Cost", value: (r) => String(r.cost) },
              { header: "Billed", value: (r) => String(r.billed) },
              { header: "Cases", value: (r) => String(r.cases) },
              { header: "Included lines", value: (r) => String(r.included_lines) },
            ]}
          />
          <Card className="shadow-card overflow-x-auto">
            {loading ? <Empty msg="Loading…" /> : !data?.consumables.length ? <Empty msg="Nothing used in this range." /> : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-end">Used</TableHead>
                    <TableHead className="text-end">Cost</TableHead>
                    <TableHead className="text-end">Billed on top</TableHead>
                    <TableHead className="text-end">Cases</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.consumables.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">
                        {r.name}
                        {r.included_lines > 0 && (
                          <div className="text-xs text-muted-foreground">
                            {r.included_lines} line{r.included_lines === 1 ? "" : "s"} included with a procedure
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-end tabular-nums">{r.quantity}</TableCell>
                      <TableCell className="text-end tabular-nums">{money(r.cost)}</TableCell>
                      <TableCell className="text-end tabular-nums text-muted-foreground">{money(r.billed)}</TableCell>
                      <TableCell className="text-end tabular-nums">{r.cases}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </TabsContent>

        {/* ---------------- tests ---------------- */}
        <TabsContent value="tests" className="space-y-3">
          <Toolbar
            title="Tests run"
            rows={data?.tests ?? []}
            filename={`tests-${range.from}-to-${range.to}`}
            columns={[
              { header: "Test", value: (r) => r.name },
              { header: "Times", value: (r) => String(r.count) },
              { header: "With contrast", value: (r) => String(r.contrast_count) },
              { header: "Doctor fees", value: (r) => String(r.doctor_fees) },
              { header: "Total", value: (r) => String(r.total) },
            ]}
          />
          <Card className="shadow-card overflow-x-auto">
            {loading ? <Empty msg="Loading…" /> : !data?.tests.length ? <Empty msg="No tests in this range." /> : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Test</TableHead>
                    <TableHead className="text-end">Times</TableHead>
                    <TableHead className="text-end">With contrast</TableHead>
                    <TableHead className="text-end">Doctor fees</TableHead>
                    <TableHead className="text-end">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.tests.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{r.name}</TableCell>
                      <TableCell className="text-end tabular-nums">{r.count}</TableCell>
                      <TableCell className="text-end tabular-nums">{r.contrast_count || "—"}</TableCell>
                      <TableCell className="text-end tabular-nums text-muted-foreground">{money(r.doctor_fees)}</TableCell>
                      <TableCell className="text-end tabular-nums font-semibold">{money(r.total)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </TabsContent>

        {/* ---------------- paid out ---------------- */}
        <TabsContent value="paidout" className="space-y-3">
          <Toolbar
            title="Where the fee went"
            rows={data?.paid_out ?? []}
            filename={`paid-out-${range.from}-to-${range.to}`}
            columns={[
              { header: "Name", value: (r) => r.name },
              { header: "Kind", value: (r) => r.kind },
              { header: "Cases", value: (r) => String(r.cases) },
              { header: "Total", value: (r) => String(r.total) },
            ]}
          />
          <Card className="shadow-card overflow-x-auto">
            {loading ? <Empty msg="Loading…" /> : !data?.paid_out.length ? <Empty msg="Nothing paid out in this range." /> : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead><TableHead>Kind</TableHead>
                    <TableHead className="text-end">Cases</TableHead>
                    <TableHead className="text-end">Total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.paid_out.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{r.name}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{r.kind}</TableCell>
                      <TableCell className="text-end tabular-nums">{r.cases}</TableCell>
                      <TableCell className="text-end tabular-nums font-semibold">{money(r.total)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
          <p className="text-xs text-muted-foreground">
            Named staff appear by name. The doctor, hospital and other charges are figures on the case with nobody
            named against them, so they are listed as the lumps they are.
          </p>
        </TabsContent>

        <TabsContent value="payroll"><ServerReport report={PayrollReportTab} range={range} formatMoney={formatMoney} cur={cur} /></TabsContent>
        <TabsContent value="assets"><ServerReport report={AssetsReport} range={range} formatMoney={formatMoney} cur={cur} /></TabsContent>
        <TabsContent value="accounts"><ServerReport report={AccountsReportTab} range={range} formatMoney={formatMoney} cur={cur} /></TabsContent>
        {currentShop.cheques_enabled && (
          <TabsContent value="cheques"><ServerReport report={ChequesReport} range={range} formatMoney={formatMoney} cur={cur} /></TabsContent>
        )}
      </Tabs>
    </div>
  );
}

function Line({
  label, value, strong, muted, total, danger,
}: { label: string; value: string; strong?: boolean; muted?: boolean; total?: boolean; danger?: boolean }) {
  return (
    <div
      className={`flex justify-between gap-4 ${muted ? "text-muted-foreground" : ""} ${
        strong ? "font-semibold" : ""
      } ${total ? "border-t pt-2 mt-1 font-bold text-base" : ""} ${danger ? "text-destructive" : ""}`}
    >
      <span>{label}</span><span>{value}</span>
    </div>
  );
}
