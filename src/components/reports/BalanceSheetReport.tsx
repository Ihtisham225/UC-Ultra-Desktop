/**
 * Reports → Balance sheet: what the shop has, what it owes and what is left for
 * the owner, on one page (lib/balance-sheet). Customers and suppliers are
 * totals only — the names are on the Ledger report, one click away.
 *
 * ⚠️ COPIED verbatim to the desktop (minus "use client") — change both.
 */
import { businessWords } from "@/lib/business-word";
import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { Failed, Loading, useReport, type MoreReportProps } from "@/components/reports/MoreReports";
import type { CsvColumn } from "@/lib/csv";
import { fmtDate } from "@/lib/date-format";
import { formatAmount } from "@/lib/format";
import { buildBalanceSheet, sheetCsvRows, type SheetCsvRow, type SheetLine, type SheetSection } from "@/lib/balance-sheet";

/** Today on this computer, as yyyy-mm-dd. */
function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const columns: CsvColumn<SheetCsvRow>[] = [
  { header: "Side", value: (r) => r.side },
  { header: "Section", value: (r) => r.section },
  { header: "Line", value: (r) => r.label },
  { header: "Amount", value: (r) => r.amount.toFixed(2) },
];

export function BalanceSheetReport({ api, ui, fromDate, toDate, fromISO, toISO, formatMoney, cur }: MoreReportProps) {
  const { Toolbar } = ui;
  const today = localToday();
  const { data, error, loading } = useReport(
    () => (api.balanceSheet ? api.balanceSheet(fromDate, toDate, fromISO, toISO) : Promise.resolve(null)),
    `${fromDate}|${toDate}|${fromISO}|${toISO}`,
  );
  const sheet = useMemo(() => (data ? buildBalanceSheet(data, toDate >= today) : null), [data, toDate, today]);
  const csv = useMemo(() => (sheet ? sheetCsvRows(sheet) : []), [sheet]);

  if (loading) return <Loading />;
  if (error || !sheet) return <Failed msg={error ?? "Could not load this report."} />;

  const amt = (n: number) => formatAmount(n, cur);
  const period = `${fmtDate(fromDate)} – ${fmtDate(toDate)}`;

  const line = (l: SheetLine) => {
    const tab = l.tab;
    const note = l.key === "profit" ? period : l.note;
    return (
      <div key={l.key} className="flex items-start justify-between gap-3 py-1.5 ps-3 print:py-0.5">
        <div className="min-w-0">
          {tab && api.openReport?.(tab, true) ? (
            <button type="button" className="text-start text-sm hover:text-primary hover:underline" title="Open the details" onClick={() => api.openReport?.(tab)}>
              {l.label}
            </button>
          ) : (
            <span className="text-sm">{l.label}</span>
          )}
          {note && <div className="text-xs text-muted-foreground">{note}</div>}
        </div>
        <div className={`text-sm tabular-nums whitespace-nowrap ${l.amount < 0 ? "text-destructive" : ""}`}>{amt(l.amount)}</div>
      </div>
    );
  };

  const section = (s: SheetSection) => (
    <div key={s.key} className="border-b py-2 last:border-b-0 print:py-1">
      <div className="flex items-baseline justify-between gap-3 font-semibold">
        <span className="text-sm">{s.label}</span>
        <span className={`text-sm tabular-nums whitespace-nowrap ${s.total < 0 ? "text-destructive" : ""}`}>{amt(s.total)}</span>
      </div>
      {s.lines.map(line)}
    </div>
  );

  const side = (title: string, sections: SheetSection[], total: number, empty: string) => (
    <div className="flex flex-col rounded-lg border">
      <div className="rounded-t-lg bg-muted/60 px-3 py-2 text-sm font-semibold">{title}</div>
      <div className="flex-1 px-3">
        {sections.length ? sections.map(section) : <p className="py-4 text-sm text-muted-foreground">{empty}</p>}
      </div>
      <div className="flex items-baseline justify-between gap-3 border-t-2 border-foreground/60 px-3 py-2 font-bold">
        <span className="text-sm">Total</span>
        <span className="text-sm tabular-nums whitespace-nowrap">{amt(total)}</span>
      </div>
    </div>
  );

  return (
    <Card className="balance-sheet shadow-card space-y-4 p-4">
      <Toolbar title={`Balance sheet as of ${fmtDate(today)} (${cur})`} rows={csv} columns={columns} filename={`balance_sheet_${today}`} />

      <div className="rounded-lg bg-primary/10 px-4 py-3">
        <div className="text-sm text-muted-foreground">Owner&apos;s share — what the business is worth</div>
        <div className={`text-2xl font-bold tabular-nums ${sheet.ownersShare < 0 ? "text-destructive" : ""}`}>{formatMoney(sheet.ownersShare, cur)}</div>
        <div className="text-xs text-muted-foreground">
          The shop has {amt(sheet.hasTotal)} and owes {amt(sheet.owesTotal)}.
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2 print:grid-cols-2 print:gap-2">
        {side(`What the ${businessWords().one} has`, sheet.has, sheet.hasTotal, "Nothing recorded yet.")}
        {side("Where it came from", [...sheet.owes, sheet.equity], sheet.rightTotal, "")}
      </div>

      {sheet.warnings.length > 0 && (
        <ul className="list-disc space-y-0.5 ps-5 text-sm text-warning">
          {sheet.warnings.map((w) => <li key={w}>{w}</li>)}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Figures are as of today; only the profit line follows the From and To dates. Opening capital is not entered in the app, so it is
        worked out from the other lines. The two sides always match, which does not prove every entry is right. Unpaid wages and sales tax
        still to be handed over are not counted as owed.
      </p>
    </Card>
  );
}
