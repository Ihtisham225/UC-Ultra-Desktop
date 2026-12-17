/**
 * Reports → Summary: every entry of the period on one sheet, with the account
 * it went through. Three views of the same rows (lib/summary-report):
 * every entry under its heading, one line per name like a daily report, or the
 * totals only — and under all of them, what each account opened and closed with.
 *
 * ⚠️ COPIED verbatim to the desktop (minus "use client") — change both.
 */
import { Fragment, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Failed, Loading, useReport, type MoreReportProps } from "@/components/reports/MoreReports";
import { Segmented } from "@/components/reports/SalesReportView";
import type { CsvColumn } from "@/lib/csv";
import type { SummaryReport as SummaryData, SummaryRow } from "@/lib/more-reports";
import { fmtDate } from "@/lib/date-format";
import { formatAmount } from "@/lib/format";
import {
  accountBox,
  countsInSummary,
  filterByAccount,
  summaryByName,
  summarySections,
  summaryTotals,
  type EntryLine,
  type NameLine,
  type SummarySection,
} from "@/lib/summary-report";

type View = "entries" | "names" | "totals";
const VIEW_KEY = "ucu.summaryView";
const VIEWS: { value: View; label: string }[] = [
  { value: "entries", label: "All entries" },
  { value: "names", label: "By name" },
  { value: "totals", label: "Totals only" },
];
const VIEW_TITLE: Record<View, string> = { entries: "Summary — every entry", names: "Summary — by name", totals: "Summary — totals" };

/** The view this computer used last. Read when the tab opens, never on the server. */
function lastView(): View {
  if (typeof window === "undefined") return "entries";
  try {
    const v = window.localStorage.getItem(VIEW_KEY);
    return VIEWS.some((x) => x.value === v) ? (v as View) : "entries";
  } catch {
    return "entries";
  }
}

const NO_DATA: SummaryData = { rows: [], accounts: [] };
const csvNum = (n: number | undefined) => (n ? n.toFixed(2) : "");
const CHEQUE: Record<string, string> = { pending: "Pending", cleared: "Cleared", bounced: "Bounced" };

type CsvEntry = EntryLine & { section: string };

export function SummaryReport({ api, ui, fromDate, toDate, fromISO, toISO, formatMoney, cur }: MoreReportProps) {
  const { KPI, Toolbar, Empty } = ui;
  const { data, error, loading } = useReport(
    () => (api.summary ? api.summary(fromDate, toDate, fromISO, toISO) : Promise.resolve(NO_DATA)),
    `${fromDate}|${toDate}|${fromISO}|${toISO}`,
  );
  const [view, setView] = useState<View>(lastView);
  const [account, setAccount] = useState("all");
  const { rows: all, accounts } = data ?? NO_DATA;

  const rows = useMemo(() => filterByAccount(all, account), [all, account]);
  const sections = useMemo(() => summarySections(rows), [rows]);
  const totals = useMemo(() => summaryTotals(sections), [sections]);
  const names = useMemo(() => summaryByName(rows), [rows]);
  const box = useMemo(() => accountBox(accounts, rows, account), [accounts, rows, account]);

  if (loading) return <Loading />;
  if (error) return <Failed msg={error} />;

  const pickView = (v: View) => {
    setView(v);
    try { window.localStorage.setItem(VIEW_KEY, v); } catch { /* private window: it just isn't remembered */ }
  };
  /** Amounts in the tables carry no currency — it is named once, above them. */
  const amt = (n: number | undefined) => (n ? formatAmount(n, cur) : "");
  /** By name has the most columns, so whole amounts drop their ".00" there. */
  const short = (n: number | undefined) => amt(n).replace(/[.,]0+$/, (z) => (Number.isInteger(n) ? "" : z));
  const accountName = account === "cheque" ? "Cheques" : account === "none" ? "No account" : account === "ledger" ? "On ledger"
    : accounts.find((a) => a.id === account)?.name ?? null;
  const entries = sections.filter((s) => !s.internal).reduce((a, s) => a + s.count, 0);
  const file = `summary_${view}_${fromDate}_${toDate}`;
  const title = `${VIEW_TITLE[view]}${accountName && account !== "all" ? ` · ${accountName}` : ""} (${cur})`;

  const ledgerText = (l: { toReceive: number; toPay: number }) => (
    <>
      {l.toReceive > 0 && <div className="text-warning whitespace-nowrap">{amt(l.toReceive)} <span className="text-xs font-normal">to receive</span></div>}
      {l.toPay > 0 && <div className="text-info whitespace-nowrap">{amt(l.toPay)} <span className="text-xs font-normal">to pay</span></div>}
    </>
  );

  const open = api.openEntry;
  const refCell = (r: SummaryRow) => {
    const link = r.sale_id || r.purchase_id || r.debt_id;
    const label = r.ref ?? (link ? "Open" : "");
    if (!link || !open) return <span className="font-mono">{label}</span>;
    return (
      <button
        type="button"
        className={`text-primary hover:underline text-start ${r.ref ? "font-mono" : "print:hidden"}`}
        title={r.sale_id ? "Open this bill" : r.purchase_id ? "Open this purchase" : "Open this ledger"}
        onClick={() => open({ sale_id: r.sale_id, purchase_id: r.purchase_id, debt_id: r.debt_id })}
      >
        {label}
      </button>
    );
  };

  const sectionHead = (s: SummarySection) => (
    <TableRow className="bg-muted/60 hover:bg-muted/60">
      <TableCell colSpan={4} className="font-semibold">
        {s.label} <span className="text-xs font-normal text-muted-foreground">({s.count}){s.internal ? " · not in the total" : ""}</span>
      </TableCell>
      <TableCell className="text-right tabular-nums font-semibold">{amt(s.in)}</TableCell>
      <TableCell className="text-right tabular-nums font-semibold">{amt(s.out)}</TableCell>
      <TableCell className="text-right tabular-nums font-semibold">{ledgerText(s)}</TableCell>
    </TableRow>
  );

  const entriesTable = () => (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead><TableHead>No.</TableHead><TableHead>Name / detail</TableHead><TableHead>Account</TableHead>
          <TableHead className="text-right">In</TableHead><TableHead className="text-right">Out</TableHead><TableHead className="text-right">On ledger</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sections.map((s) => (
          <Fragment key={s.key}>
            {sectionHead(s)}
            {s.lines.map((l) => {
              const live = countsInSummary(l.row);
              const struck = live ? "" : "line-through";
              return (
                <TableRow key={l.row.id} className={live ? undefined : "opacity-60"}>
                  <TableCell className="text-xs whitespace-nowrap">{fmtDate(l.row.date)}</TableCell>
                  <TableCell className="text-xs">{refCell(l.row)}</TableCell>
                  <TableCell>
                    <div>{l.name}</div>
                    {detailOf(l) && <div className="text-xs text-muted-foreground">{detailOf(l)}</div>}
                  </TableCell>
                  <TableCell className="text-xs">
                    {l.account}
                    {l.row.cheque_status && <span className="text-muted-foreground"> · {CHEQUE[l.row.cheque_status]}</span>}
                  </TableCell>
                  <TableCell className={`text-right tabular-nums text-success ${struck}`}>{amt(l.in)}</TableCell>
                  <TableCell className={`text-right tabular-nums text-destructive ${struck}`}>{amt(l.out)}</TableCell>
                  <TableCell className="text-right tabular-nums">{ledgerText(l)}</TableCell>
                </TableRow>
              );
            })}
          </Fragment>
        ))}
        {totalRow(4)}
      </TableBody>
    </Table>
  );

  const totalRow = (span: number) => (
    <TableRow className="border-t-2">
      <TableCell colSpan={span} className="font-bold">Total</TableCell>
      <TableCell className="text-right tabular-nums font-bold text-success">{formatAmount(totals.in, cur)}</TableCell>
      <TableCell className="text-right tabular-nums font-bold text-destructive">{formatAmount(totals.out, cur)}</TableCell>
      <TableCell className="text-right tabular-nums font-bold">{ledgerText(totals)}</TableCell>
    </TableRow>
  );

  const totalsTable = () => (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Type</TableHead><TableHead className="text-right">Entries</TableHead>
          <TableHead className="text-right">In</TableHead><TableHead className="text-right">Out</TableHead><TableHead className="text-right">On ledger</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sections.map((s) => (
          <TableRow key={s.key} className={s.internal ? "text-muted-foreground" : undefined}>
            <TableCell className="font-medium">{s.label}{s.internal && <span className="text-xs font-normal"> · not in the total</span>}</TableCell>
            <TableCell className="text-right tabular-nums">{s.count}</TableCell>
            <TableCell className="text-right tabular-nums">{amt(s.in)}</TableCell>
            <TableCell className="text-right tabular-nums">{amt(s.out)}</TableCell>
            <TableCell className="text-right tabular-nums">{ledgerText(s)}</TableCell>
          </TableRow>
        ))}
        {totalRow(2)}
      </TableBody>
    </Table>
  );

  const namesTable = () => (
    <Table className={`summary-names ${names.columns.length > 8 ? "summary-names-wide" : ""} ${names.columns.length > 10 ? "summary-names-widest" : ""} text-xs [&_td]:px-2 [&_th]:px-1.5`}>
      <TableHeader>
        <TableRow>
          <TableHead>Head of account</TableHead><TableHead>Account</TableHead>
          {names.columns.map((c) => <TableHead key={c.key} className="text-right">{c.label}</TableHead>)}
        </TableRow>
      </TableHeader>
      <TableBody>
        {names.lines.map((l) => (
          <TableRow key={l.key}>
            <TableCell className="font-medium">{l.name}</TableCell>
            <TableCell className="text-xs">{l.account}</TableCell>
            {names.columns.map((c) => <TableCell key={c.key} className="text-right tabular-nums">{short(l.amounts[c.key])}</TableCell>)}
          </TableRow>
        ))}
        <TableRow className="border-t-2">
          <TableCell colSpan={2} className="font-bold">Total</TableCell>
          {names.columns.map((c) => <TableCell key={c.key} className="text-right tabular-nums font-bold">{short(names.totals[c.key])}</TableCell>)}
        </TableRow>
      </TableBody>
    </Table>
  );

  const toolbar = () => {
    if (view === "names") {
      const cols: CsvColumn<NameLine>[] = [
        { header: "Head of account", value: (l) => l.name },
        { header: "Account", value: (l) => l.account },
        ...names.columns.map((c) => ({ header: c.label, value: (l: NameLine) => csvNum(l.amounts[c.key]) })),
      ];
      return <Toolbar title={title} rows={names.lines} columns={cols} filename={file} />;
    }
    const amounts = [
      { header: "In", value: (l: { in: number }) => csvNum(l.in) },
      { header: "Out", value: (l: { out: number }) => csvNum(l.out) },
      { header: "On ledger, to receive", value: (l: { toReceive: number }) => csvNum(l.toReceive) },
      { header: "On ledger, to pay", value: (l: { toPay: number }) => csvNum(l.toPay) },
    ];
    if (view === "totals") {
      const cols: CsvColumn<SummarySection>[] = [
        { header: "Type", value: (s) => s.label },
        { header: "Entries", value: (s) => s.count },
        ...(amounts as CsvColumn<SummarySection>[]),
      ];
      return <Toolbar title={title} rows={sections} columns={cols} filename={file} />;
    }
    const flat: CsvEntry[] = sections.flatMap((s) => s.lines.map((l) => ({ ...l, section: s.label })));
    const cols: CsvColumn<CsvEntry>[] = [
      { header: "Date", value: (l) => l.row.date },
      { header: "Type", value: (l) => l.section },
      { header: "Number", value: (l) => l.row.ref ?? "" },
      { header: "Name", value: (l) => l.name },
      { header: "Details", value: (l) => detailOf(l) },
      { header: "Account", value: (l) => l.account },
      { header: "Cheque status", value: (l) => (l.row.cheque_status ? CHEQUE[l.row.cheque_status] : "") },
      ...(amounts as CsvColumn<CsvEntry>[]),
    ];
    return <Toolbar title={title} rows={flat} columns={cols} filename={file} />;
  };

  const moved = sections.find((s) => s.internal);
  const empty = view === "names" ? names.lines.length === 0 : sections.length === 0;
  const showBox = account !== "cheque" && account !== "none" && account !== "ledger";

  return (
    <div className="summary-report space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Segmented value={view} onChange={pickView} options={VIEWS} />
        <Select value={account} onValueChange={setAccount}>
          <SelectTrigger className="h-9 w-48" aria-label="Account"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Every account</SelectItem>
            {accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
            <SelectItem value="cheque">Cheques</SelectItem>
            <SelectItem value="none">No account</SelectItem>
            <SelectItem value="ledger">On ledger (not paid)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <KPI label="Money in" value={formatMoney(totals.in, cur)} />
        <KPI label="Money out" value={formatMoney(totals.out, cur)} />
        <KPI label="Net" value={formatMoney(totals.in - totals.out, cur)} sub={`${entries} ${entries === 1 ? "entry" : "entries"}`} />
        <KPI
          label="Left on the ledger"
          value={formatMoney(totals.toReceive - totals.toPay, cur)}
          sub={`To receive ${formatMoney(totals.toReceive, cur)} · To pay ${formatMoney(totals.toPay, cur)}`}
        />
      </div>

      <Card className="shadow-card p-4">
        {toolbar()}
        {empty ? <Empty msg="No entries in this range." /> : (
          <div className="mt-3 overflow-x-auto">
            {view === "names" ? namesTable() : view === "totals" ? totalsTable() : entriesTable()}
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          {view === "names"
            ? "One line per name and account. “On ledger” lines were not paid, so no money moved."
            : "On ledger is what was left unpaid. No money moved, so it is never counted in In or Out."}
          {" "}A cheque counts on the day it was taken or given; a bounced one is left out of the totals.
          {moved && (view === "names"
            ? " Transfers between your own accounts are not in this view."
            : " Transfers and cleared cheques only moved money between your own accounts, so they are not in the total.")}
        </p>
      </Card>

      {showBox && box.accounts.length > 0 && (
        <Card className="shadow-card p-4">
          <h3 className="font-semibold">What each account holds ({cur})</h3>
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead><TableHead className="text-right">Opening</TableHead>
                  <TableHead className="text-right">In</TableHead><TableHead className="text-right">Out</TableHead><TableHead className="text-right">Closing</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {box.accounts.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-medium">{a.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatAmount(a.opening, cur)}</TableCell>
                    <TableCell className="text-right tabular-nums">{amt(a.money_in)}</TableCell>
                    <TableCell className="text-right tabular-nums">{amt(a.money_out)}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold">{formatAmount(a.closing, cur)}</TableCell>
                  </TableRow>
                ))}
                {box.accounts.length > 1 && (
                  <TableRow className="border-t-2">
                    <TableCell className="font-bold">Total</TableCell>
                    <TableCell className="text-right tabular-nums font-bold">{formatAmount(box.total.opening, cur)}</TableCell>
                    <TableCell className="text-right tabular-nums font-bold">{amt(box.total.money_in)}</TableCell>
                    <TableCell className="text-right tabular-nums font-bold">{amt(box.total.money_out)}</TableCell>
                    <TableCell className="text-right tabular-nums font-bold">{formatAmount(box.total.closing, cur)}</TableCell>
                  </TableRow>
                )}
                {box.loose.map((l) => (
                  <TableRow key={l.label} className="text-muted-foreground">
                    <TableCell>{l.label}</TableCell><TableCell />
                    <TableCell className="text-right tabular-nums">{amt(l.in)}</TableCell>
                    <TableCell className="text-right tabular-nums">{amt(l.out)}</TableCell><TableCell />
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            In and Out here are everything that moved through each account, transfers between accounts and cleared cheques included.
            {box.loose.length > 0 && " The grey lines are money in this report that is in no account."}
          </p>
        </Card>
      )}
    </div>
  );
}

/** The small line under a name, without repeating the name. */
function detailOf(l: EntryLine): string {
  const r = l.row;
  if (r.kind === "expense") {
    // Its category is the name, so only who was paid and the note are left to say.
    const note = r.head && r.detail?.startsWith(r.head) ? r.detail.slice(r.head.length).replace(/^ · /, "") : r.detail;
    return [r.party_name ? `to ${r.party_name}` : null, note].filter(Boolean).join(" · ");
  }
  return r.detail ?? "";
}
