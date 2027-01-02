/**
 * Reports page tabs whose figures come from the server: Assets, Payroll,
 * Returns, Cash & bank, Cheques and Collection. Each host passes its own data source
 * (`api`: server actions on the web, RPC on the terminal) and its own KPI /
 * toolbar / empty-state pieces, so these read exactly like the other tabs.
 *
 * ⚠️ COPIED verbatim to the desktop (minus "use client") — change both.
 */

import { useEffect, useMemo, useState, type ComponentType } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { CsvColumn } from "@/lib/csv";
import { CustomerTypeBadge, useCustomerTypeFilter } from "@/components/CustomerType";
import { partyInLedgerKey } from "@/lib/customer-type";
import { accountStatement, statementPeriod } from "@/lib/account-statement";
import { formatQty } from "@/lib/format";
import { fmtDate, fmtDateTime } from "@/lib/date-format";
import { ChequeStatement } from "@/components/reports/ChequeStatement";
import { CatalogFilterBar, useCatalogFilter, useCatalogLists } from "@/components/reports/CatalogFilterBar";
import {
  ACCOUNT_KIND_LABELS,
  type AccountHistoryLine,
  type AccountsReport,
  type AssetReportRow,
  type ChequeReportRow,
  type CollectionRow,
  type MoreReportsApi,
  type PaymentKind,
  type PaymentRow,
  type PaymentsReport as PaymentsData,
  PAYMENT_KIND_LABEL,
  type PayrollReport,
  type ReturnReportRow,
} from "@/lib/more-reports";
import { searchText } from "@/lib/phone";

export interface MoreReportsUi {
  KPI: ComponentType<{ label: string; value: string; sub?: string }>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Toolbar: ComponentType<{ title: string; rows: any[]; columns: CsvColumn<any>[]; filename: string }>;
  Empty: ComponentType<{ msg: string }>;
}

export interface MoreReportProps {
  api: MoreReportsApi;
  ui: MoreReportsUi;
  /** yyyy-mm-dd, already validated by the page. */
  fromDate: string;
  toDate: string;
  /** Start / end of those days as instants. */
  fromISO: string;
  toISO: string;
  formatMoney: (n: number | string, c?: string) => string;
  cur: string;
}

export const Loading = () => <div className="p-8 text-center text-muted-foreground">Loading…</div>;
export const Failed = ({ msg }: { msg: string }) => (
  <Card className="p-8 text-center text-sm text-muted-foreground">{msg}</Card>
);

/**
 * Loads one report whenever `key` (its inputs) changes, and ignores answers
 * that arrive after the inputs moved on. Loading is derived — the answer on
 * hand belongs to an older key — so no state is set inside the effect itself.
 */
export function useReport<T>(load: () => Promise<T>, key: string) {
  const [state, setState] = useState<{ key: string | null; data: T | null; error: string | null }>({ key: null, data: null, error: null });
  useEffect(() => {
    let live = true;
    load()
      .then((data) => { if (live) setState({ key, data, error: null }); })
      .catch((e) => { if (live) setState({ key, data: null, error: e instanceof Error ? e.message : "Could not load this report." }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { data: state.data, error: state.error, loading: state.key !== key };
}

const NO_ASSETS: AssetReportRow[] = [];
const NO_PAYROLL: PayrollReport = { employees: [], payments: [] };
const NO_RETURNS: ReturnReportRow[] = [];
const NO_ACCOUNTS: AccountsReport = { accounts: [], by_kind: [] };
const NO_CHEQUES: ChequeReportRow[] = [];

const money2 = (n: number) => n.toFixed(2);

/* ---------- Assets ---------- */

/** An asset with no life: kept at cost, or taken off profit in one go. Null when it wears out. */
const keptLabel = (r: AssetReportRow) =>
  r.method === "keep" ? "Kept as it is" : r.method === "deduct" ? "Kept as it is, deducted" : null;

export function AssetsReport({ api, ui, fromDate, toDate, formatMoney, cur }: MoreReportProps) {
  const { KPI, Toolbar, Empty } = ui;
  const { data, error, loading } = useReport(() => api.assets(fromDate, toDate), `${fromDate}|${toDate}`);
  const rows = data ?? NO_ASSETS;

  const stats = useMemo(() => {
    const inUse = rows.filter((r) => r.book_value > 0 || r.status === "active");
    return {
      inUse: inUse.length,
      cost: inUse.reduce((a, r) => a + r.cost, 0),
      book: rows.reduce((a, r) => a + r.book_value, 0),
      depreciation: rows.reduce((a, r) => a + r.depreciation, 0),
      bought: rows.filter((r) => r.bought_in_period),
      gain: rows.reduce((a, r) => a + (r.gain ?? 0), 0),
      disposed: rows.filter((r) => r.gain !== null).length,
    };
  }, [rows]);

  const status = (r: AssetReportRow) =>
    r.status === "active" ? "In use" : r.status === "sold" ? `Sold ${r.disposed_at ? fmtDate(r.disposed_at) : ""}` : `Written off ${r.disposed_at ? fmtDate(r.disposed_at) : ""}`;

  const columns: CsvColumn<AssetReportRow>[] = [
    { header: "Asset", value: (r) => r.name },
    { header: "Category", value: (r) => r.category ?? "" },
    { header: "Bought", value: (r) => r.purchase_date },
    { header: "Cost", value: (r) => money2(r.cost) },
    { header: "Type", value: (r) => keptLabel(r) ?? "Loses value over time" },
    { header: "Life (months)", value: (r) => r.useful_life_months || "" },
    { header: "Per month", value: (r) => money2(r.monthly) },
    { header: "Off profit in period", value: (r) => money2(r.depreciation) },
    { header: "Accumulated", value: (r) => money2(r.accumulated) },
    { header: "Book value", value: (r) => money2(r.book_value) },
    { header: "Status", value: (r) => status(r).trim() },
    { header: "Gain / loss", value: (r) => (r.gain === null ? "" : money2(r.gain)) },
  ];

  if (loading) return <Loading />;
  if (error) return <Failed msg={error} />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Assets in use" value={String(stats.inUse)} sub={`Cost ${formatMoney(stats.cost, cur)}`} />
        <KPI label="Book value" value={formatMoney(stats.book, cur)} sub={`on ${fmtDate(toDate)}`} />
        <KPI label="Taken off profit in period" value={formatMoney(stats.depreciation, cur)} sub="depreciation, and assets deducted in full" />
        <KPI
          label="Bought in period"
          value={formatMoney(stats.bought.reduce((a, r) => a + r.cost, 0), cur)}
          sub={stats.disposed > 0 ? `${stats.disposed} sold / written off · ${stats.gain >= 0 ? "gain" : "loss"} ${formatMoney(Math.abs(stats.gain), cur)}` : `${stats.bought.length} assets`}
        />
      </div>
      <Card className="shadow-card p-4">
        <Toolbar title="Fixed assets" rows={rows} columns={columns} filename={`assets_${fromDate}_${toDate}`} />
        {rows.length === 0 ? <Empty msg="No assets recorded yet." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Asset</TableHead><TableHead>Bought</TableHead>
                  <TableHead className="text-right">Cost</TableHead><TableHead className="text-right">Per month</TableHead>
                  <TableHead className="text-right">In period</TableHead><TableHead className="text-right">Accumulated</TableHead>
                  <TableHead className="text-right">Book value</TableHead><TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">
                      {r.name}
                      {(r.category || keptLabel(r)) && (
                        <div className="text-xs text-muted-foreground">{[r.category, keptLabel(r)].filter(Boolean).join(" · ")}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">{fmtDate(r.purchase_date)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(r.cost, cur)}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.monthly ? formatMoney(r.monthly, cur) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.depreciation ? formatMoney(r.depreciation, cur) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(r.accumulated, cur)}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{formatMoney(r.book_value, cur)}</TableCell>
                    <TableCell className="text-xs">
                      {status(r)}
                      {r.gain !== null && (
                        <div className={r.gain >= 0 ? "text-success" : "text-destructive"}>
                          {r.gain >= 0 ? "Gain" : "Loss"} {formatMoney(Math.abs(r.gain), cur)}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Straight-line, by the day: (cost − salvage value) spread over the asset&apos;s useful life. Book value is cost less
          everything charged up to the end of the period; an asset sold or written off has none left. An asset kept as it is
          isn&apos;t spread: it stays at cost, or its whole price comes off profit on the day it was bought.
        </p>
      </Card>
    </div>
  );
}

/* ---------- Payroll ---------- */

const PAY_TYPE: Record<string, string> = { salary: "Salary", advance: "Advance", bonus: "Bonus" };
const PERIOD: Record<string, string> = {
  daily: "day", weekly: "week", fortnightly: "fortnight", monthly: "month",
  quarterly: "quarter", half_yearly: "half-year", yearly: "year", custom: "period",
};

export function PayrollReportTab({ api, ui, fromDate, toDate, formatMoney, cur }: MoreReportProps) {
  const { KPI, Toolbar, Empty } = ui;
  const { data, error, loading } = useReport(() => api.payroll(fromDate, toDate), `${fromDate}|${toDate}`);
  const report = data ?? NO_PAYROLL;

  const totals = useMemo(() => report.employees.reduce(
    (a, e) => ({ salary: a.salary + e.salary, advance: a.advance + e.advance, bonus: a.bonus + e.bonus, total: a.total + e.total, awaiting: a.awaiting + e.awaiting }),
    { salary: 0, advance: 0, bonus: 0, total: 0, awaiting: 0 },
  ), [report]);
  const paidPeople = report.employees.filter((e) => e.total !== 0).length;

  const empCols: CsvColumn<PayrollReport["employees"][number]>[] = [
    { header: "Employee", value: (r) => r.name },
    { header: "Wage", value: (r) => (r.salary_amount ? `${money2(r.salary_amount)} / ${PERIOD[r.salary_period ?? ""] ?? "period"}` : "") },
    { header: "Salary paid", value: (r) => money2(r.salary) },
    { header: "Advances", value: (r) => money2(r.advance) },
    { header: "Bonuses", value: (r) => money2(r.bonus) },
    { header: "Total paid", value: (r) => money2(r.total) },
    { header: "Payslips", value: (r) => r.payslips },
    { header: "Payslips net", value: (r) => money2(r.payslips_net) },
    { header: "Awaiting payment", value: (r) => money2(r.awaiting) },
  ];
  const payCols: CsvColumn<PayrollReport["payments"][number]>[] = [
    { header: "Date", value: (r) => r.date },
    { header: "Employee", value: (r) => r.employee },
    { header: "Type", value: (r) => PAY_TYPE[r.type] ?? r.type },
    { header: "Account", value: (r) => r.account ?? "" },
    { header: "Note", value: (r) => r.note ?? "" },
    { header: "Amount", value: (r) => money2(r.amount) },
  ];

  if (loading) return <Loading />;
  if (error) return <Failed msg={error} />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Paid to staff" value={formatMoney(totals.total, cur)} sub={`${paidPeople} ${paidPeople === 1 ? "person" : "people"} · ${report.payments.length} payments`} />
        <KPI label="Salaries" value={formatMoney(totals.salary, cur)} sub={`Bonuses ${formatMoney(totals.bonus, cur)}`} />
        <KPI label="Advances" value={formatMoney(totals.advance, cur)} sub="taken back on payslips" />
        <KPI label="Awaiting payment" value={formatMoney(totals.awaiting, cur)} sub="finalized payslips not yet paid" />
      </div>
      <Card className="shadow-card p-4">
        <Toolbar title="By employee" rows={report.employees} columns={empCols} filename={`payroll_staff_${fromDate}_${toDate}`} />
        {report.employees.length === 0 ? <Empty msg="No staff on the payroll." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead><TableHead className="text-right">Wage</TableHead>
                  <TableHead className="text-right">Salary</TableHead><TableHead className="text-right">Advances</TableHead>
                  <TableHead className="text-right">Bonuses</TableHead><TableHead className="text-right">Total paid</TableHead>
                  <TableHead className="text-right">Awaiting</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.employees.map((e) => (
                  <TableRow key={e.key}>
                    <TableCell className="font-medium">
                      {e.name}
                      {!e.is_active && <span className="ml-2 text-xs text-muted-foreground">(left)</span>}
                      {e.payslips > 0 && <div className="text-xs text-muted-foreground">{e.payslips} payslip{e.payslips === 1 ? "" : "s"} · net {formatMoney(e.payslips_net, cur)}</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-xs whitespace-nowrap">
                      {e.salary_amount ? `${formatMoney(e.salary_amount, cur)} / ${PERIOD[e.salary_period ?? ""] ?? "period"}` : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{e.salary ? formatMoney(e.salary, cur) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{e.advance ? formatMoney(e.advance, cur) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{e.bonus ? formatMoney(e.bonus, cur) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{formatMoney(e.total, cur)}</TableCell>
                    <TableCell className="text-right tabular-nums">{e.awaiting ? formatMoney(e.awaiting, cur) : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
      <Card className="shadow-card p-4">
        <Toolbar title="Payments in this period" rows={report.payments} columns={payCols} filename={`payroll_payments_${fromDate}_${toDate}`} />
        {report.payments.length === 0 ? <Empty msg="No wages paid in this range." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead><TableHead>Employee</TableHead><TableHead>Type</TableHead>
                  <TableHead>Account</TableHead><TableHead>Note</TableHead><TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="text-xs whitespace-nowrap">{fmtDate(p.date)}</TableCell>
                    <TableCell className="font-medium">{p.employee}</TableCell>
                    <TableCell>{PAY_TYPE[p.type] ?? p.type}</TableCell>
                    <TableCell className="text-xs">{p.account ?? "—"}</TableCell>
                    <TableCell className="max-w-[16rem] truncate text-xs">{p.note ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(p.amount, cur)}</TableCell>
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

/* ---------- Returns ---------- */

type ReturnFilter = "all" | "customer" | "supplier";

export function ReturnsReport({ api, ui, fromDate, toDate, fromISO, toISO, formatMoney, cur }: MoreReportProps) {
  const { KPI, Toolbar, Empty } = ui;
  const { data, error, loading } = useReport(() => api.returns(fromISO, toISO), `${fromISO}|${toISO}`);
  const [show, setShow] = useState<ReturnFilter>("all");
  const catalog = useCatalogLists(api.catalog);
  const people = useCustomerTypeFilter();
  const raw = useMemo(
    () => (data ?? NO_RETURNS).filter((r) => !people.filtered || (r.kind === "customer" && people.matchBill(r.party_id, r.till))),
    [data, people],
  );
  const rawItems = useMemo(() => raw.flatMap((r) => r.items ?? []), [raw]);
  const cf = useCatalogFilter(rawItems, catalog.categories, catalog.brands);
  // Category / Brand: only returns holding a matching line, and only those lines
  // count — quantity and amount become the matching goods' value.
  const all = useMemo(() => {
    if (!cf.filtered) return raw;
    return raw.flatMap((r) => {
      const hits = (r.items ?? []).filter(cf.match);
      if (!hits.length) return [];
      return [{
        ...r,
        lines: hits.length,
        quantity: hits.reduce((a, i) => a + i.quantity, 0),
        amount: hits.reduce((a, i) => a + i.line_total, 0),
        deduction: 0,
      }];
    });
  }, [raw, cf.filtered, cf.match]);
  const rows = show === "all" ? all : all.filter((r) => r.kind === show);

  const sum = (list: ReturnReportRow[]) => list.reduce((a, r) => a + r.amount, 0);
  const fromCustomers = all.filter((r) => r.kind === "customer");
  const toSuppliers = all.filter((r) => r.kind === "supplier");

  const columns: CsvColumn<ReturnReportRow>[] = [
    { header: "Date", value: (r) => r.date.slice(0, 16).replace("T", " ") },
    { header: "Number", value: (r) => r.number ?? "" },
    { header: "Type", value: (r) => (r.kind === "customer" ? "From customer" : "To supplier") },
    { header: "Party", value: (r) => r.party ?? "" },
    { header: "Against", value: (r) => r.against ?? "" },
    { header: "Quantity", value: (r) => r.quantity },
    { header: "Deduction", value: (r) => money2(r.deduction) },
    { header: "Amount", value: (r) => money2(r.amount) },
    { header: "Settled", value: (r) => (r.to_ledger ? "Ledger" : r.account ?? "") },
    { header: "Reason", value: (r) => r.reason ?? "" },
  ];

  if (loading) return <Loading />;
  if (error) return <Failed msg={error} />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Refunded to customers" value={formatMoney(sum(fromCustomers), cur)} sub={`${fromCustomers.length} returns`} />
        <KPI label="Kept as deductions" value={formatMoney(fromCustomers.reduce((a, r) => a + r.deduction, 0), cur)} sub="withheld from refunds" />
        <KPI label="Sent back to suppliers" value={formatMoney(sum(toSuppliers), cur)} sub={`${toSuppliers.length} returns`} />
        <KPI label="Settled on the ledger" value={formatMoney(sum(all.filter((r) => r.to_ledger)), cur)} sub="no cash moved" />
      </div>
      <Card className="shadow-card p-4">
        <Toolbar title={cf.filtered ? `Returns — ${cf.label}` : "Returns"} rows={rows} columns={columns} filename={`returns_${fromDate}_${toDate}${cf.filtered ? "_filtered" : ""}`} />
        {(cf.options.categories.length > 0 || cf.options.brands.length > 0) && (
          <div className="mt-3 flex flex-wrap items-end gap-3 print:hidden"><CatalogFilterBar state={cf} /></div>
        )}
        {cf.filtered && (
          <p className="mt-2 text-xs text-muted-foreground print:hidden">Amounts show only the matching goods&apos; value, before any deduction.</p>
        )}
        <div className="mt-3 flex gap-1 p-1 bg-muted rounded-lg w-fit print:hidden">
          {([["all", "All"], ["customer", "From customers"], ["supplier", "To suppliers"]] as const).map(([k, label]) => (
            <Button key={k} size="sm" variant={show === k ? "default" : "ghost"} onClick={() => setShow(k)} className="h-7 px-2 text-xs">{label}</Button>
          ))}
        </div>
        {rows.length === 0 ? <Empty msg="No returns in this range." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead><TableHead>Number</TableHead><TableHead>Party</TableHead>
                  <TableHead>Against</TableHead><TableHead className="text-right">Qty</TableHead>
                  <TableHead className="text-right">Amount</TableHead><TableHead>Settled</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={`${r.kind}:${r.id}`}>
                    <TableCell className="text-xs whitespace-nowrap">{fmtDateTime(r.date)}</TableCell>
                    <TableCell className="font-mono text-xs">{r.number ?? "—"}</TableCell>
                    <TableCell>
                      <div className="font-medium">{r.party ?? (r.kind === "customer" ? "Walk-in" : "—")}<CustomerTypeBadge partyId={r.kind === "customer" ? r.party_id : null} className="ms-1.5" /></div>
                      <div className="text-xs text-muted-foreground">
                        {r.kind === "customer" ? "From customer" : "To supplier"}
                        {r.reason ? ` · ${r.reason}` : ""}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{r.against ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatQty(r.quantity)}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">
                      {formatMoney(r.amount, cur)}
                      {r.deduction > 0 && <div className="text-xs font-normal text-muted-foreground">−{formatMoney(r.deduction, cur)} kept</div>}
                    </TableCell>
                    <TableCell className="text-xs">{r.to_ledger ? "Ledger" : r.account ?? "—"}</TableCell>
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

/* ---------- Cash & bank ---------- */

const ALL_ACCOUNTS = "__all__";

/** Every account side by side, or one account's own history. */
export function AccountsReportTab(props: MoreReportProps) {
  const { api, ui, fromDate, toDate, formatMoney, cur } = props;
  const { KPI, Toolbar, Empty } = ui;
  const [accountId, setAccountId] = useState(ALL_ACCOUNTS);
  const { data, error, loading } = useReport(() => api.accounts(fromDate, toDate), `${fromDate}|${toDate}`);
  const report = data ?? NO_ACCOUNTS;
  const t = report.accounts.reduce(
    (a, r) => ({ opening: a.opening + r.opening, in: a.in + r.money_in, out: a.out + r.money_out, closing: a.closing + r.closing }),
    { opening: 0, in: 0, out: 0, closing: 0 },
  );

  const accCols: CsvColumn<AccountsReport["accounts"][number]>[] = [
    { header: "Account", value: (r) => r.name },
    { header: "Type", value: (r) => r.type },
    { header: "Opening", value: (r) => money2(r.opening) },
    { header: "Money in", value: (r) => money2(r.money_in) },
    { header: "Money out", value: (r) => money2(r.money_out) },
    { header: "Closing", value: (r) => money2(r.closing) },
  ];
  const kindCols: CsvColumn<AccountsReport["by_kind"][number]>[] = [
    { header: "For", value: (r) => ACCOUNT_KIND_LABELS[r.kind] ?? r.kind },
    { header: "Money in", value: (r) => money2(r.money_in) },
    { header: "Money out", value: (r) => money2(r.money_out) },
  ];

  // ⚠️ An account picked already keeps its history on screen while the dates
  // reload — the list would otherwise blink away under it.
  const [names, setNames] = useState<AccountsReport["accounts"]>([]);
  if (data && data.accounts !== names) setNames(data.accounts);
  const picked = names.find((a) => a.id === accountId);
  const picker = (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <span className="text-sm text-muted-foreground">Account</span>
      <Select value={accountId} onValueChange={setAccountId}>
        <SelectTrigger className="h-9 w-64" aria-label="Account"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_ACCOUNTS}>All accounts</SelectItem>
          {names.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}{a.is_archived ? " (archived)" : ""}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
  if (picked) {
    return (
      <div className="space-y-4">
        {picker}
        <AccountHistoryView key={picked.id} {...props} account={picked} />
      </div>
    );
  }

  if (loading) return <Loading />;
  if (error) return <Failed msg={error} />;

  return (
    <div className="space-y-4">
      {picker}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Opening balance" value={formatMoney(t.opening, cur)} sub={`on ${fmtDate(fromDate)}`} />
        <KPI label="Money in" value={formatMoney(t.in, cur)} />
        <KPI label="Money out" value={formatMoney(t.out, cur)} />
        <KPI label="Closing balance" value={formatMoney(t.closing, cur)} sub={`on ${fmtDate(toDate)}`} />
      </div>
      <Card className="shadow-card p-4">
        <Toolbar title="Accounts" rows={report.accounts} columns={accCols} filename={`cash_bank_${fromDate}_${toDate}`} />
        {report.accounts.length === 0 ? <Empty msg="No money accounts yet." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead><TableHead className="text-right">Opening</TableHead>
                  <TableHead className="text-right">Money in</TableHead><TableHead className="text-right">Money out</TableHead>
                  <TableHead className="text-right">Closing</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.accounts.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-medium">
                      <button type="button" className="text-start hover:underline" title="See this account's history" onClick={() => setAccountId(a.id)}>
                        {a.name}
                      </button>
                      <span className="ml-2 text-xs text-muted-foreground capitalize">{a.type}{a.is_archived ? " · archived" : ""}</span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(a.opening, cur)}</TableCell>
                    <TableCell className="text-right tabular-nums text-success">{a.money_in ? formatMoney(a.money_in, cur) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums text-destructive">{a.money_out ? formatMoney(a.money_out, cur) : "—"}</TableCell>
                    <TableCell className={`text-right tabular-nums font-semibold ${a.closing < 0 ? "text-destructive" : ""}`}>{formatMoney(a.closing, cur)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
      <Card className="shadow-card p-4">
        <Toolbar title="What the money moved for" rows={report.by_kind} columns={kindCols} filename={`cash_bank_by_type_${fromDate}_${toDate}`} />
        {report.by_kind.length === 0 ? <Empty msg="No money moved in this range." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow><TableHead>For</TableHead><TableHead className="text-right">Money in</TableHead><TableHead className="text-right">Money out</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {report.by_kind.map((k) => (
                  <TableRow key={k.kind}>
                    <TableCell className="font-medium">{ACCOUNT_KIND_LABELS[k.kind] ?? k.kind}</TableCell>
                    <TableCell className="text-right tabular-nums">{k.money_in ? formatMoney(k.money_in, cur) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{k.money_out ? formatMoney(k.money_out, cur) : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Transfers between your own accounts show as money out of one and into the other, so they cancel out in the totals.
        </p>
      </Card>
    </div>
  );
}

/** Everything that moved through one account, with the balance after each line. */
function AccountHistoryView({ api, ui, fromDate, toDate, formatMoney, cur, account }: MoreReportProps & { account: AccountsReport["accounts"][number] }) {
  const { KPI, Toolbar, Empty } = ui;
  // Its full history first; the dates at the top of the page narrow it on request.
  const [whole, setWhole] = useState(true);
  const { data, error, loading } = useReport(() => api.accountHistory(account.id), account.id);
  const from = whole ? "" : fromDate;
  const to = whole ? "" : toDate;
  const s = useMemo(() => {
    const lines = (data?.lines ?? []).map((l) => ({
      ...l, label: [ACCOUNT_KIND_LABELS[l.kind] ?? l.kind, l.transfer_name ?? l.person].filter(Boolean).join(" · "),
    }));
    const st = accountStatement(lines, data?.opening_balance ?? 0, from, to, false);
    const byId = new Map(lines.map((l) => [l.id, l]));
    return { ...st, rows: st.rows.map((r) => byId.get(r.id)!) };
  }, [data, from, to]);

  if (loading) return <Loading />;
  if (error) return <Failed msg={error} />;

  const period = statementPeriod(from, to);
  const open = api.openEntry;
  const openHint = (l: AccountHistoryLine) =>
    !open ? null : l.sale_id ? "Open this bill" : l.purchase_id ? "Open this purchase" : l.debt_id ? "Open this ledger" : null;
  const columns: CsvColumn<(typeof s.rows)[number]>[] = [
    { header: "Date", value: (r) => r.date },
    { header: "Detail", value: (r) => r.label },
    { header: "Note", value: (r) => r.note ?? "" },
    { header: "Money in", value: (r) => (r.amount > 0 ? money2(r.amount) : "") },
    { header: "Money out", value: (r) => (r.amount < 0 ? money2(-r.amount) : "") },
    { header: "Balance", value: (r) => money2(r.running) },
  ];

  return (
    <>
      <div className="flex gap-2 print:hidden">
        <Button type="button" size="sm" variant={whole ? "default" : "outline"} aria-pressed={whole} onClick={() => setWhole(true)}>Full history</Button>
        <Button type="button" size="sm" variant={whole ? "outline" : "default"} aria-pressed={!whole} onClick={() => setWhole(false)}>
          {fmtDate(fromDate)} – {fmtDate(toDate)}
        </Button>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Opening balance" value={formatMoney(s.opening, cur)} sub={from ? `on ${fmtDate(from)}` : "when the account was added"} />
        <KPI label="Money in" value={formatMoney(s.moneyIn, cur)} />
        <KPI label="Money out" value={formatMoney(s.moneyOut, cur)} />
        <KPI label="Closing balance" value={formatMoney(s.closing, cur)} sub={to ? `on ${fmtDate(to)}` : "now"} />
      </div>
      <Card className="shadow-card p-4">
        <Toolbar
          title={`${account.name} · ${period}`} rows={s.rows} columns={columns}
          filename={`${account.name.replace(/[^\p{L}\p{N}]+/gu, "_").toLowerCase()}_${whole ? "full_history" : `${fromDate}_${toDate}`}`}
        />
        {s.rows.length === 0 ? <Empty msg="Nothing moved through this account in this period." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead><TableHead>Detail</TableHead>
                  <TableHead className="text-right">Money in</TableHead><TableHead className="text-right">Money out</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {/* Newest first: what just happened is what gets checked. */}
                {[...s.rows].reverse().map((l) => {
                  const hint = openHint(l);
                  return (
                    <TableRow key={l.id}>
                      <TableCell className="whitespace-nowrap">{fmtDate(l.date)}</TableCell>
                      <TableCell>
                        {hint ? (
                          <button
                            type="button" title={hint} className="text-start font-medium text-primary hover:underline"
                            onClick={() => open?.({ sale_id: l.sale_id, purchase_id: l.purchase_id, debt_id: l.debt_id })}
                          >
                            {l.label}
                          </button>
                        ) : <span className="font-medium">{l.label}</span>}
                        {l.note && <div className="text-xs text-muted-foreground">{l.note}</div>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-success">{l.amount > 0 ? formatMoney(l.amount, cur) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums text-destructive">{l.amount < 0 ? formatMoney(-l.amount, cur) : "—"}</TableCell>
                      <TableCell className={`text-right tabular-nums font-semibold ${l.running < 0 ? "text-destructive" : ""}`}>{formatMoney(l.running, cur)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
    </>
  );
}

/* ---------- Cheques ---------- */

const CHEQUE_STATUS: Record<string, string> = { pending: "Pending", cleared: "Cleared", bounced: "Bounced" };

/** The period's cheques at a glance, or how each one was paid (searchable, printable). */
export function ChequesReport(props: MoreReportProps) {
  const [view, setView] = useState<"overview" | "statement">("overview");
  if (!props.api.chequeStatement) return <ChequesOverview {...props} />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 print:hidden" role="group" aria-label="View">
        <Button size="sm" variant={view === "overview" ? "default" : "outline"} aria-pressed={view === "overview"} onClick={() => setView("overview")}>Overview</Button>
        <Button size="sm" variant={view === "statement" ? "default" : "outline"} aria-pressed={view === "statement"} onClick={() => setView("statement")}>Statement (how each was paid)</Button>
      </div>
      {view === "overview" ? <ChequesOverview {...props} /> : <ChequeStatement {...props} />}
    </div>
  );
}

function ChequesOverview({ api, ui, fromDate, toDate, formatMoney, cur }: MoreReportProps) {
  const { KPI, Toolbar, Empty } = ui;
  const { data, error, loading } = useReport(() => api.cheques(fromDate, toDate), `${fromDate}|${toDate}`);
  const people = useCustomerTypeFilter();
  const rows = (data ?? NO_CHEQUES).filter((r) => people.matchParty(r.party_id));
  const inPeriod = (d: string | null) => !!d && d >= fromDate && d <= toDate;

  const pendingIn = rows.filter((r) => r.status === "pending" && r.direction === "received");
  const pendingOut = rows.filter((r) => r.status === "pending" && r.direction === "issued");
  // Received and issued cheques are money going opposite ways — never add them together.
  const settled = (status: ChequeReportRow["status"], direction: ChequeReportRow["direction"]) =>
    rows.filter((r) => r.status === status && r.direction === direction && inPeriod(r.settled_on));
  const sum = (list: ChequeReportRow[]) => list.reduce((a, r) => a + r.amount, 0);
  // Pending: what is still to come. Bounced: what never came.
  const left = (list: ChequeReportRow[]) => sum(list) - list.reduce((a, r) => a + (r.paid ?? 0), 0);
  const clearedIn = settled("cleared", "received"), clearedOut = settled("cleared", "issued");
  const bouncedIn = settled("bounced", "received"), bouncedOut = settled("bounced", "issued");
  const outLine = (list: ChequeReportRow[], verb: string, total = sum) => (list.length ? ` · ${verb} ${formatMoney(total(list), cur)}` : "");

  const columns: CsvColumn<ChequeReportRow>[] = [
    { header: "Cheque date", value: (r) => r.cheque_date },
    { header: "Number", value: (r) => r.number },
    { header: "Bank", value: (r) => r.bank ?? "" },
    { header: "Party", value: (r) => r.party },
    { header: "Direction", value: (r) => (r.direction === "received" ? "Received" : "Issued") },
    { header: "Status", value: (r) => CHEQUE_STATUS[r.status] ?? r.status },
    { header: "Cleared / bounced on", value: (r) => r.settled_on ?? "" },
    { header: "Amount", value: (r) => money2(r.amount) },
    { header: "Paid in parts", value: (r) => money2(r.paid ?? 0) },
  ];

  if (loading) return <Loading />;
  if (error) return <Failed msg={error} />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Pending to receive" value={formatMoney(left(pendingIn), cur)} sub={`${pendingIn.length} cheques`} />
        <KPI label="Pending to pay" value={formatMoney(left(pendingOut), cur)} sub={`${pendingOut.length} cheques`} />
        <KPI label="Received & cleared" value={formatMoney(sum(clearedIn), cur)} sub={`${clearedIn.length} in period${outLine(clearedOut, "paid out")}`} />
        <KPI label="Received & bounced" value={formatMoney(left(bouncedIn), cur)} sub={`${bouncedIn.length} in period${outLine(bouncedOut, "yours bounced", left)}`} />
      </div>
      <Card className="shadow-card p-4">
        <Toolbar title="Cheques" rows={rows} columns={columns} filename={`cheques_${fromDate}_${toDate}`} />
        {rows.length === 0 ? <Empty msg="No cheques pending or in this range." /> : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Cheque date</TableHead><TableHead>Number</TableHead><TableHead>Party</TableHead>
                  <TableHead>Status</TableHead><TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-xs whitespace-nowrap">{fmtDate(r.cheque_date)}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {r.number}
                      {r.bank && <div className="font-sans text-muted-foreground">{r.bank}</div>}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{r.party}<CustomerTypeBadge partyId={r.party_id} className="ms-1.5" /></div>
                      <div className="text-xs text-muted-foreground">{r.direction === "received" ? "Received" : "Issued"}</div>
                    </TableCell>
                    <TableCell className={`text-xs ${r.status === "bounced" ? "text-destructive" : r.status === "pending" ? "text-warning" : "text-success"}`}>
                      {CHEQUE_STATUS[r.status] ?? r.status}
                      {r.settled_on && <span className="text-muted-foreground"> · {fmtDate(r.settled_on)}</span>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">
                      {formatMoney(r.amount, cur)}
                      {(r.paid ?? 0) > 0 && <div className="text-xs font-normal text-muted-foreground">{formatMoney(r.paid!, cur)} paid in parts</div>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          Every pending cheque is listed whatever its date; cleared and bounced ones show when they were dated or settled in this range.
        </p>
      </Card>
    </div>
  );
}

/* ---------- Collection ---------- */

const NO_COLLECTIONS: CollectionRow[] = [];
const VIA_LABEL: Record<CollectionRow["via"], string> = {
  cash: "Cash", bank: "Bank", wallet: "Wallet", cheque: "Cheque", none: "No account",
};
/** A bounced cheque brought nothing in — listed, never totalled. */
const counts = (r: CollectionRow) => r.cheque_status !== "bounced";

interface CollectionByCustomer {
  key: string;
  person_name: string;
  phone: string | null;
  payments: number;
  collected: number;
  discount: number;
  last: string;
}

/**
 * What customers paid against their khata in the period: totals by how it
 * came in, one line per customer, and every payment. Settlements made by goods
 * (a credit bill set off against credit held) and return credits are not
 * collections and never appear here.
 */
export function CollectionReport({ api, ui, fromDate, toDate, formatMoney, cur }: MoreReportProps) {
  const { KPI, Toolbar, Empty } = ui;
  const { data, error, loading } = useReport(() => api.collection(fromDate, toDate), `${fromDate}|${toDate}`);
  const people = useCustomerTypeFilter();
  const rows = useMemo(() => (data ?? NO_COLLECTIONS).filter((r) => people.matchParty(partyInLedgerKey(r.party_key))), [data, people]);
  const [view, setView] = useState<"customers" | "payments">("customers");

  const live = rows.filter(counts);
  const sum = (list: CollectionRow[]) => list.reduce((a, r) => a + r.amount, 0);
  const total = sum(live);
  const cash = sum(live.filter((r) => r.via === "cash"));
  const banked = sum(live.filter((r) => r.via === "bank" || r.via === "wallet"));
  const cheques = live.filter((r) => r.via === "cheque");
  const pendingCheques = cheques.filter((r) => r.cheque_status === "pending");
  const unassigned = sum(live.filter((r) => r.via === "none"));
  const discount = live.reduce((a, r) => a + r.discount, 0);
  const bounced = rows.filter((r) => !counts(r));

  const byCustomer = useMemo(() => {
    const map = new Map<string, CollectionByCustomer>();
    for (const r of rows) {
      if (!counts(r)) continue;
      const c = map.get(r.party_key) ?? { key: r.party_key, person_name: r.person_name, phone: r.phone, payments: 0, collected: 0, discount: 0, last: r.date };
      c.payments += 1;
      c.collected = Math.round((c.collected + r.amount) * 100) / 100;
      c.discount = Math.round((c.discount + r.discount) * 100) / 100;
      if (r.date > c.last) c.last = r.date;
      if (!c.phone && r.phone) c.phone = r.phone;
      map.set(r.party_key, c);
    }
    return [...map.values()].sort((a, b) => b.collected - a.collected);
  }, [rows]);

  const customerCols: CsvColumn<CollectionByCustomer>[] = [
    { header: "Customer", value: (r) => r.person_name },
    { header: "Phone", value: (r) => r.phone ?? "" },
    { header: "Payments", value: (r) => r.payments },
    { header: "Collected", value: (r) => money2(r.collected) },
    { header: "Discount", value: (r) => money2(r.discount) },
    { header: "Last paid", value: (r) => r.last },
  ];
  const paymentCols: CsvColumn<CollectionRow>[] = [
    { header: "Date", value: (r) => r.date },
    { header: "Receipt", value: (r) => r.receipt_number ?? "" },
    { header: "Customer", value: (r) => r.person_name },
    { header: "Phone", value: (r) => r.phone ?? "" },
    { header: "Via", value: (r) => VIA_LABEL[r.via] },
    { header: "Account / cheque", value: (r) => r.via_label },
    { header: "Cheque status", value: (r) => (r.cheque_status ? CHEQUE_STATUS[r.cheque_status] : "") },
    { header: "Bills", value: (r) => (r.advance ? "Advance" : r.bills) },
    { header: "More than owed", value: (r) => money2(r.extra) },
    { header: "Amount", value: (r) => money2(r.amount) },
    { header: "Discount", value: (r) => money2(r.discount) },
  ];

  if (loading) return <Loading />;
  if (error) return <Failed msg={error} />;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Collected" value={formatMoney(total, cur)} sub={`${live.length} ${live.length === 1 ? "payment" : "payments"} · ${byCustomer.length} ${byCustomer.length === 1 ? "customer" : "customers"}`} />
        <KPI label="Cash" value={formatMoney(cash, cur)} sub={unassigned > 0 ? `No account ${formatMoney(unassigned, cur)}` : undefined} />
        <KPI label="Bank & wallet" value={formatMoney(banked, cur)} />
        <KPI
          label="Cheques"
          value={formatMoney(sum(cheques), cur)}
          sub={[
            pendingCheques.length ? `${formatMoney(sum(pendingCheques), cur)} not cleared yet` : null,
            bounced.length ? `${bounced.length} bounced, not counted` : null,
          ].filter(Boolean).join(" · ") || undefined}
        />
      </div>
      {discount > 0 && (
        <p className="text-xs text-muted-foreground">
          Discount given to settle: <span className="font-medium tabular-nums">{formatMoney(discount, cur)}</span> — written off, not collected.
        </p>
      )}

      <div className="flex gap-1 print:hidden">
        <Button size="sm" variant={view === "customers" ? "default" : "outline"} onClick={() => setView("customers")}>By customer</Button>
        <Button size="sm" variant={view === "payments" ? "default" : "outline"} onClick={() => setView("payments")}>Every payment</Button>
      </div>

      {view === "customers" ? (
        <Card className="shadow-card p-4">
          <Toolbar title="Collected by customer" rows={byCustomer} columns={customerCols} filename={`collection_by_customer_${fromDate}_${toDate}`} />
          {byCustomer.length === 0 ? <Empty msg="Nothing collected from customers in this range." /> : (
            <div className="mt-3 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Customer</TableHead><TableHead className="text-right">Payments</TableHead>
                    <TableHead className="text-right">Discount</TableHead><TableHead className="text-right">Collected</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {byCustomer.map((c) => (
                    <TableRow key={c.key}>
                      <TableCell>
                        <div className="font-medium">{c.person_name}<CustomerTypeBadge partyId={partyInLedgerKey(c.key)} className="ms-1.5" /></div>
                        <div className="text-xs text-muted-foreground">
                          {[c.phone, `last paid ${fmtDate(c.last)}`].filter(Boolean).join(" · ")}
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{c.payments}</TableCell>
                      <TableCell className="text-right tabular-nums">{c.discount > 0 ? formatMoney(c.discount, cur) : "—"}</TableCell>
                      <TableCell className="text-right tabular-nums font-semibold">{formatMoney(c.collected, cur)}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow>
                    <TableCell className="font-semibold">Total</TableCell>
                    <TableCell className="text-right tabular-nums">{live.length}</TableCell>
                    <TableCell className="text-right tabular-nums">{discount > 0 ? formatMoney(discount, cur) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums font-bold">{formatMoney(total, cur)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          )}
        </Card>
      ) : (
        <Card className="shadow-card p-4">
          <Toolbar title="Every payment" rows={rows} columns={paymentCols} filename={`collection_payments_${fromDate}_${toDate}`} />
          {rows.length === 0 ? <Empty msg="Nothing collected from customers in this range." /> : (
            <div className="mt-3 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead><TableHead>Customer</TableHead><TableHead>Via</TableHead>
                    <TableHead className="text-right">Discount</TableHead><TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.id} className={counts(r) ? undefined : "opacity-60"}>
                      <TableCell className="text-xs whitespace-nowrap">
                        {fmtDate(r.date)}
                        {r.receipt_number && <div className="font-mono text-muted-foreground">{r.receipt_number}</div>}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{r.person_name}<CustomerTypeBadge partyId={partyInLedgerKey(r.party_key)} className="ms-1.5" /></div>
                        <div className="text-xs text-muted-foreground">
                          {r.advance
                            ? "More than owed — held as credit"
                            : [
                                r.bills > 1 ? `Spread over ${r.bills} bills` : r.phone,
                                r.extra > 0 ? `${formatMoney(r.extra, cur)} more than owed, held as credit` : null,
                              ].filter(Boolean).join(" · ")}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">
                        {r.via_label}
                        {r.cheque_status && (
                          <span className={r.cheque_status === "bounced" ? "text-destructive" : r.cheque_status === "pending" ? "text-warning" : "text-success"}>
                            {" "}· {CHEQUE_STATUS[r.cheque_status]}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{r.discount > 0 ? formatMoney(r.discount, cur) : "—"}</TableCell>
                      <TableCell className={`text-right tabular-nums font-semibold ${counts(r) ? "" : "line-through"}`}>{formatMoney(r.amount, cur)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Payments customers made against their ledger. A cheque counts on the day it was taken; a bounced one is struck through and left out of the totals. Bills set off against credit and returns credited to the ledger moved no money, so they are not here.
          </p>
        </Card>
      )}
    </div>
  );
}

/* ---------- Payments: every payment in and out ---------- */

const NO_PAYMENTS: PaymentsData = { rows: [], accounts: [] };
const paymentCounts = (r: PaymentRow) => r.cheque_status !== "bounced";
const ACCOUNT_TYPE: Record<string, string> = { cash: "Cash", bank: "Bank", wallet: "Wallet" };
const PAYMENT_KINDS = Object.keys(PAYMENT_KIND_LABEL) as PaymentKind[];

interface PaymentGroup {
  key: string;
  name: string;
  sub: string | null;
  count: number;
  in: number;
  out: number;
  /** Left on the ledger: + they owe you, − you owe them. */
  ledger: number;
}

/** Signed ledger amount of a row: + owed to you, − owed by you. */
const ledgerSigned = (r: PaymentRow) => (r.dir !== "ledger" ? 0 : r.owed === "by_you" ? -r.amount : r.amount);

/**
 * Every payment in and out — sales, the ledger both ways, purchases, refunds,
 * expenses and wages — with who it was to or from and the account it went
 * through. Rows are filtered on the page; by person / by account are views of
 * the same filtered rows, so all three always agree.
 */
export function PaymentsReport({ api, ui, fromDate, toDate, fromISO, toISO, formatMoney, cur }: MoreReportProps) {
  const { KPI, Toolbar, Empty } = ui;
  const { data, error, loading } = useReport(
    () => (api.payments ? api.payments(fromDate, toDate, fromISO, toISO) : Promise.resolve(NO_PAYMENTS)),
    `${fromDate}|${toDate}|${fromISO}|${toISO}`,
  );
  const people = useCustomerTypeFilter();
  // A walk-in's bill counts as the till it was made at; everything else goes by the person.
  const all = useMemo(
    () => (data ?? NO_PAYMENTS).rows.filter((r) => {
      const id = partyInLedgerKey(r.party_key ?? "");
      return r.sale_id ? people.matchBill(id, r.till) : people.matchParty(id);
    }),
    [data, people],
  );
  const accounts = (data ?? NO_PAYMENTS).accounts;
  const [view, setView] = useState<"payments" | "people" | "accounts">("payments");
  const [dir, setDir] = useState<"all" | "in" | "out" | "money" | "ledger">("all");
  /** A person picked from "By person": the list narrows to everything of theirs. */
  const [person, setPerson] = useState<{ key: string; name: string } | null>(null);
  const [kind, setKind] = useState<"all" | PaymentKind>("all");
  const [account, setAccount] = useState<string>("all");
  const [q, setQ] = useState("");

  const rows = useMemo(() => {
    const needle = searchText(q);
    return all.filter((r) =>
      (dir === "all" || (dir === "money" ? r.dir !== "ledger" : r.dir === dir)) &&
      (!person || (r.party_key ?? "none") === person.key) &&
      (kind === "all" || r.kind === kind) &&
      (account === "all" || (account === "none" ? !r.account_id && r.via !== "cheque" : account === "cheque" ? r.via === "cheque" : r.account_id === account)) &&
      (!needle || [r.party_name, r.party_phone, r.ref, r.via_label, r.detail, PAYMENT_KIND_LABEL[r.kind]]
        .some((v) => v?.toLowerCase().includes(needle))));
  }, [all, dir, kind, account, q, person]);

  const live = rows.filter(paymentCounts);
  const sum = (list: PaymentRow[]) => Math.round(list.reduce((a, r) => a + r.amount, 0) * 100) / 100;
  const totalIn = sum(live.filter((r) => r.dir === "in"));
  const totalOut = sum(live.filter((r) => r.dir === "out"));
  const bounced = rows.length - live.length;
  const owedToYou = sum(live.filter((r) => r.dir === "ledger" && r.owed !== "by_you"));
  const owedByYou = sum(live.filter((r) => r.dir === "ledger" && r.owed === "by_you"));
  const returnedBy = (a: PaymentKind, b: PaymentKind) => live.filter((r) => r.kind === a || r.kind === b);
  const fromCustomers = returnedBy("refund", "return_credit");
  const toSuppliers = returnedBy("supplier_refund", "supplier_return_credit");
  const paidBack = sum(fromCustomers.filter((r) => r.kind === "refund"));
  const moneyCount = live.filter((r) => r.dir !== "ledger").length;

  const groupOf = (list: PaymentRow[], keyOf: (r: PaymentRow) => string, label: (r: PaymentRow) => { name: string; sub: string | null }) => {
    const map = new Map<string, PaymentGroup>();
    for (const r of list) {
      const key = keyOf(r);
      const g = map.get(key) ?? { key, ...label(r), count: 0, in: 0, out: 0, ledger: 0 };
      g.count += 1;
      if (r.dir === "in") g.in = Math.round((g.in + r.amount) * 100) / 100;
      else if (r.dir === "out") g.out = Math.round((g.out + r.amount) * 100) / 100;
      else g.ledger = Math.round((g.ledger + ledgerSigned(r)) * 100) / 100;
      if (!g.sub) g.sub = label(r).sub;
      map.set(key, g);
    }
    return [...map.values()].sort((a, b) => b.in + b.out + Math.abs(b.ledger) - (a.in + a.out + Math.abs(a.ledger)));
  };
  const byPerson = useMemo(
    () => groupOf(live,
      (r) => r.party_key ?? "none",
      (r) => r.party_key
        ? { name: r.party_name ?? "—", sub: [r.party_role, r.party_phone].filter(Boolean).join(" · ") || null }
        : { name: "No person named", sub: "Walk-in sales, expenses with no payee…" },
    ),
    [live],
  );
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const byAccount = useMemo(
    () => groupOf(live.filter((r) => r.dir !== "ledger"),
      // With no account, the payment method still says how it was paid.
      (r) => r.account_id ?? (r.via === "cheque" ? "cheque" : `none:${r.via_label}`),
      (r) => {
        const a = r.account_id ? accountById.get(r.account_id) : null;
        if (a) return { name: a.name, sub: ACCOUNT_TYPE[a.type] ?? a.type };
        if (r.via === "cheque") return { name: "Cheques", sub: "Counted on the day they were taken" };
        return { name: r.via_label, sub: "Recorded without choosing an account" };
      },
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [live, accounts],
  );

  const paymentCols: CsvColumn<PaymentRow>[] = [
    { header: "Date", value: (r) => r.date },
    { header: "In / out", value: (r) => (r.dir === "in" ? "In" : r.dir === "out" ? "Out" : "On ledger") },
    { header: "Type", value: (r) => PAYMENT_KIND_LABEL[r.kind] },
    { header: "Number", value: (r) => r.ref ?? "" },
    { header: "Customer / supplier", value: (r) => r.party_name ?? "" },
    { header: "Role", value: (r) => r.party_role ?? "" },
    { header: "Phone", value: (r) => r.party_phone ?? "" },
    { header: "Account / cheque", value: (r) => r.via_label },
    { header: "Cheque status", value: (r) => (r.cheque_status ? CHEQUE_STATUS[r.cheque_status] : "") },
    { header: "Details", value: (r) => r.detail ?? "" },
    { header: "In", value: (r) => (r.dir === "in" ? money2(r.amount) : "") },
    { header: "Out", value: (r) => (r.dir === "out" ? money2(r.amount) : "") },
    { header: "On ledger", value: (r) => (r.dir === "ledger" ? money2(ledgerSigned(r)) : "") },
  ];
  const groupCols = (title: string): CsvColumn<PaymentGroup>[] => [
    { header: title, value: (g) => g.name },
    { header: "Details", value: (g) => g.sub ?? "" },
    { header: "Payments", value: (g) => g.count },
    { header: "In", value: (g) => money2(g.in) },
    { header: "Out", value: (g) => money2(g.out) },
    { header: "Net", value: (g) => money2(g.in - g.out) },
    { header: "On ledger (+ they owe you)", value: (g) => money2(g.ledger) },
  ];

  if (loading) return <Loading />;
  if (error) return <Failed msg={error} />;

  const open = api.openEntry;
  const canOpen = (r: PaymentRow) => !!open && !!(r.sale_id || r.purchase_id || r.debt_id);
  const refHint = (r: PaymentRow) => (r.sale_id ? "Open this bill" : r.purchase_id ? "Open this purchase" : "Open this ledger");

  /** + they owe you, − you owe them. */
  const ledgerCell = (v: number) =>
    Math.abs(v) < 0.005 ? "—" : (
      <span className={v > 0 ? "text-warning" : "text-info"}>
        {formatMoney(Math.abs(v), cur)} <span className="text-xs font-normal">{v > 0 ? "they owe" : "you owe"}</span>
      </span>
    );
  const pickPerson = (g: PaymentGroup) => {
    setPerson({ key: g.key, name: g.name });
    setDir("all"); setKind("all"); setAccount("all"); setQ("");
    setView("payments");
  };
  const groupTable = (title: string, groups: PaymentGroup[], withLedger = false, onPick?: (g: PaymentGroup) => void) => (
    <Card className="shadow-card p-4">
      <Toolbar title={`Payments by ${title.toLowerCase()}`} rows={groups} columns={groupCols(title)} filename={`payments_by_${title.toLowerCase()}_${fromDate}_${toDate}`} />
      {groups.length === 0 ? <Empty msg="No payments match." /> : (
        <div className="mt-3 overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{title}</TableHead><TableHead className="text-right">Payments</TableHead>
                <TableHead className="text-right">In</TableHead><TableHead className="text-right">Out</TableHead><TableHead className="text-right">Net</TableHead>
                {withLedger && <TableHead className="text-right">On ledger</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map((g) => (
                <TableRow
                  key={g.key}
                  className={onPick ? "cursor-pointer hover:bg-muted/50" : undefined}
                  onClick={onPick ? () => onPick(g) : undefined}
                  title={onPick ? `Show everything for ${g.name}` : undefined}
                >
                  <TableCell>
                    <div className={`font-medium ${onPick ? "text-primary" : ""}`}>{g.name}</div>
                    {g.sub && <div className="text-xs text-muted-foreground">{g.sub}</div>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{g.count}</TableCell>
                  <TableCell className="text-right tabular-nums text-success">{g.in > 0 ? formatMoney(g.in, cur) : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums text-destructive">{g.out > 0 ? formatMoney(g.out, cur) : "—"}</TableCell>
                  <TableCell className="text-right tabular-nums font-semibold">{formatMoney(g.in - g.out, cur)}</TableCell>
                  {withLedger && <TableCell className="text-right tabular-nums">{ledgerCell(g.ledger)}</TableCell>}
                </TableRow>
              ))}
              <TableRow>
                <TableCell className="font-semibold">Total</TableCell>
                <TableCell className="text-right tabular-nums">{groups.reduce((a, g) => a + g.count, 0)}</TableCell>
                <TableCell className="text-right tabular-nums font-semibold text-success">{formatMoney(totalIn, cur)}</TableCell>
                <TableCell className="text-right tabular-nums font-semibold text-destructive">{formatMoney(totalOut, cur)}</TableCell>
                <TableCell className="text-right tabular-nums font-bold">{formatMoney(totalIn - totalOut, cur)}</TableCell>
                {withLedger && <TableCell className="text-right tabular-nums font-semibold">{ledgerCell(owedToYou - owedByYou)}</TableCell>}
              </TableRow>
            </TableBody>
          </Table>
        </div>
      )}
    </Card>
  );

  return (
    <div className="space-y-4">
      {person && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm print:hidden">
          <span>Everything for <b>{person.name}</b> — money in and out, bills and purchases left unpaid, returns, ledger entries and cheques.</span>
          <Button size="sm" variant="outline" className="ms-auto h-7" onClick={() => { setPerson(null); setView("people"); }}>Back to everyone</Button>
        </div>
      )}
      {person && <div className="hidden print:block text-sm font-semibold">{person.name}</div>}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <KPI label="Money in" value={formatMoney(totalIn, cur)} sub={`${live.filter((r) => r.dir === "in").length} payments`} />
        <KPI label="Money out" value={formatMoney(totalOut, cur)} sub={`${live.filter((r) => r.dir === "out").length} payments`} />
        <KPI label="Net" value={formatMoney(totalIn - totalOut, cur)} sub={totalIn - totalOut >= 0 ? "More came in than went out" : "More went out than came in"} />
        <KPI
          label="Left on the ledger"
          value={formatMoney(owedToYou - owedByYou, cur)}
          sub={`They owe ${formatMoney(owedToYou, cur)} · You owe ${formatMoney(owedByYou, cur)}`}
        />
        <KPI
          label="Customer returns"
          value={formatMoney(sum(fromCustomers), cur)}
          sub={[
            `${fromCustomers.length} return${fromCustomers.length === 1 ? "" : "s"}`,
            fromCustomers.length ? `${formatMoney(paidBack, cur)} paid back` : null,
            toSuppliers.length ? `${toSuppliers.length} to suppliers, ${formatMoney(sum(toSuppliers), cur)}` : null,
          ].filter(Boolean).join(" · ")}
        />
        <KPI label="Payments" value={String(moneyCount)} sub={bounced ? `${bounced} bounced cheque${bounced === 1 ? "" : "s"}, not counted` : undefined} />
      </div>

      <div className="flex flex-wrap gap-2 print:hidden">
        <Select value={dir} onValueChange={(v) => setDir(v as typeof dir)}>
          <SelectTrigger className="h-9 w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Everything</SelectItem>
            <SelectItem value="money">Money in and out</SelectItem>
            <SelectItem value="in">Money in</SelectItem>
            <SelectItem value="out">Money out</SelectItem>
            <SelectItem value="ledger">Left on the ledger</SelectItem>
          </SelectContent>
        </Select>
        <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
          <SelectTrigger className="h-9 w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Every type</SelectItem>
            {PAYMENT_KINDS.map((k) => <SelectItem key={k} value={k}>{PAYMENT_KIND_LABEL[k]}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={account} onValueChange={setAccount}>
          <SelectTrigger className="h-9 w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Every account</SelectItem>
            {accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
            <SelectItem value="cheque">Cheques</SelectItem>
            <SelectItem value="none">No account</SelectItem>
          </SelectContent>
        </Select>
        <Input className="h-9 w-56" placeholder="Search name, phone, number…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="flex gap-1 print:hidden">
        <Button size="sm" variant={view === "payments" ? "default" : "outline"} onClick={() => setView("payments")}>Every payment</Button>
        <Button size="sm" variant={view === "people" ? "default" : "outline"} onClick={() => setView("people")}>By person</Button>
        <Button size="sm" variant={view === "accounts" ? "default" : "outline"} onClick={() => setView("accounts")}>By account</Button>
      </div>

      {view === "people" ? groupTable("Person", byPerson, true, pickPerson) : view === "accounts" ? groupTable("Account", byAccount) : (
        <Card className="shadow-card p-4">
          <Toolbar title="Every payment" rows={rows} columns={paymentCols} filename={`payments_${fromDate}_${toDate}`} />
          {rows.length === 0 ? <Empty msg="No payments in this range." /> : (
            <div className="mt-3 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead><TableHead>Type</TableHead><TableHead>Customer / supplier</TableHead>
                    <TableHead>Account</TableHead><TableHead className="text-right">In</TableHead><TableHead className="text-right">Out</TableHead>
                    <TableHead className="text-right">On ledger</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => {
                    const a = r.account_id ? accountById.get(r.account_id) : null;
                    return (
                      <TableRow key={r.id} className={paymentCounts(r) ? undefined : "opacity-60"}>
                        <TableCell className="text-xs whitespace-nowrap">{fmtDate(r.date)}</TableCell>
                        <TableCell className="text-xs">
                          <div className="font-medium">{PAYMENT_KIND_LABEL[r.kind]}</div>
                          {r.ref && (canOpen(r) ? (
                            <button
                              type="button"
                              title={refHint(r)}
                              className="font-mono text-primary hover:underline"
                              onClick={() => open?.({ sale_id: r.sale_id, purchase_id: r.purchase_id, debt_id: r.debt_id })}
                            >
                              {r.ref}
                            </button>
                          ) : <span className="font-mono text-muted-foreground">{r.ref}</span>)}
                          {!r.ref && canOpen(r) && (
                            <button
                              type="button"
                              className="text-primary hover:underline"
                              onClick={() => open?.({ sale_id: r.sale_id, purchase_id: r.purchase_id, debt_id: r.debt_id })}
                            >
                              {refHint(r)}
                            </button>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{r.party_name ?? <span className="text-muted-foreground font-normal">—</span>}<CustomerTypeBadge partyId={partyInLedgerKey(r.party_key ?? "")} className="ms-1.5" /></div>
                          <div className="text-xs text-muted-foreground">
                            {[r.party_role, r.party_phone, r.detail].filter(Boolean).join(" · ")}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs">
                          <div>{r.via_label}</div>
                          {a && (ACCOUNT_TYPE[a.type] ?? a.type).toLowerCase() !== a.name.trim().toLowerCase() && (
                            <div className="text-muted-foreground">{ACCOUNT_TYPE[a.type] ?? a.type} account</div>
                          )}
                          {r.cheque_status && (
                            <div className={r.cheque_status === "bounced" ? "text-destructive" : r.cheque_status === "pending" ? "text-warning" : "text-success"}>
                              {CHEQUE_STATUS[r.cheque_status]}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className={`text-right tabular-nums font-semibold text-success ${paymentCounts(r) ? "" : "line-through"}`}>
                          {r.dir === "in" ? formatMoney(r.amount, cur) : ""}
                        </TableCell>
                        <TableCell className={`text-right tabular-nums font-semibold text-destructive ${paymentCounts(r) ? "" : "line-through"}`}>
                          {r.dir === "out" ? formatMoney(r.amount, cur) : ""}
                        </TableCell>
                        <TableCell className="text-right tabular-nums font-semibold">
                          {r.dir === "ledger" ? ledgerCell(ledgerSigned(r)) : ""}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  <TableRow>
                    <TableCell colSpan={4} className="font-semibold">Total</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold text-success">{formatMoney(totalIn, cur)}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold text-destructive">{formatMoney(totalOut, cur)}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{ledgerCell(owedToYou - owedByYou)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Every payment that moved money — sales, ledger payments received and given, purchases paid, refunds, expenses, wages and cheques —
            and, under On ledger, what was left unpaid: bills and purchases not paid in full, returns put on the ledger, and ledger entries made without money. Those are not money, so they stay out of Money in / out.
            A cheque counts on the day it was taken; a bounced one is struck through and left out of the totals. Ledger entries settled by goods moved no money, so they are not here.
            In By person, click a name to see everything for that person.
          </p>
        </Card>
      )}
    </div>
  );
}
