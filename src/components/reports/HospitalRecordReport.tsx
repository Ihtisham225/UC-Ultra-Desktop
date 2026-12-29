/**
 * A hospital's entry-by-entry reports (lib/hospital-records): one list per tab,
 * with its figures above it, a CSV and a print.
 *
 * ⚠️ COPIED to the desktop app (`src/components/reports/`), without the
 * directive above. The figures come from the server already added up, so they
 * cover the whole range even when the list is cut short.
 */
import { format } from "date-fns";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Failed, Loading, useReport, type MoreReportsUi } from "@/components/reports/MoreReports";
import type { CsvColumn } from "@/lib/csv";
import { fmtDate, fmtTime } from "@/lib/date-format";
import { formatAmount, formatQty } from "@/lib/format";
import type { HospitalRecordKind, HospitalRecordRows, HospitalRecords, RecordRange } from "@/lib/hospital-records";
import type { HospitalReportsApi } from "@/lib/hospital-reports";
import { LEAVE_STATUS_LABEL } from "@/lib/leaves";
import { PAYSLIP_STATUS_LABELS } from "@/lib/payroll";
import { SHIFT_LABEL } from "@/lib/shifts";

type Value = string | number | null | undefined;

interface Column<R> {
  header: string;
  value: (r: R) => Value;
  /** How it is written. "day" is a plain date, "instant" a moment shown as its day, "time" its hour. */
  as?: "money" | "number" | "day" | "instant" | "time";
  /** A second, smaller line in the same cell. In the CSV these have columns of their own. */
  under?: (r: R) => Value;
  strong?: boolean;
  /** In the CSV only: the screen shows it under another column. */
  csvOnly?: boolean;
}

interface RecordView<R> {
  title: string;
  empty: string;
  columns: Column<R>[];
  note?: string;
  /** So many columns that the printed sheet needs small type. */
  wide?: boolean;
}

const cap = (s: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ") : "");
const label = (labels: Record<string, string>, key: string | null) => (key ? labels[key] ?? cap(key) : "");
const join = (...parts: Value[]) => parts.filter(Boolean).join(" · ");
const isRight = (as?: string) => as === "money" || as === "number";

const VIEWS: { [K in HospitalRecordKind]: RecordView<HospitalRecordRows[K]> } = {
  discharges: {
    title: "Every discharge in full",
    empty: "No discharges in this range.",
    wide: true,
    note: "Net is the procedure fee less everything the case cost: goods, tests and every charge. Items counts what was added on top; goods that came with the procedure are under “Included goods”.",
    columns: [
      { header: "Date", value: (r) => r.date, as: "day", under: (r) => join(r.number, r.payment) },
      { header: "Case", value: (r) => r.number, csvOnly: true },
      { header: "Patient", value: (r) => r.patient, under: (r) => join(r.mr_no, r.cath_id) },
      { header: "MR No", value: (r) => r.mr_no, csvOnly: true },
      { header: "Cath ID", value: (r) => r.cath_id, csvOnly: true },
      { header: "Procedures", value: (r) => r.procedures, under: (r) => r.notes },
      { header: "Items", value: (r) => r.items, as: "number" },
      { header: "Tests", value: (r) => r.tests, as: "number" },
      { header: "Procedure fee", value: (r) => r.fee, as: "money", strong: true },
      { header: "Included goods", value: (r) => r.included_goods, as: "money" },
      { header: "Added goods", value: (r) => r.added_goods, as: "money" },
      { header: "Tests cost", value: (r) => r.tests_cost, as: "money" },
      { header: "Doctor", value: (r) => r.doctor, as: "money" },
      { header: "Hospital", value: (r) => r.hospital, as: "money" },
      { header: "Staff", value: (r) => r.staff, as: "money", under: (r) => r.staff_names },
      { header: "Other", value: (r) => r.other, as: "money" },
      { header: "Net", value: (r) => r.net, as: "money", strong: true },
      { header: "Staff names", value: (r) => r.staff_names, csvOnly: true },
      { header: "Payment", value: (r) => r.payment, csvOnly: true },
      { header: "Notes", value: (r) => r.notes, csvOnly: true },
    ],
  },
  performed: {
    title: "Every procedure done",
    empty: "No procedures in this range.",
    columns: [
      { header: "Date", value: (r) => r.date, as: "day" },
      { header: "Case", value: (r) => r.number },
      { header: "MR No", value: (r) => r.mr_no },
      { header: "Patient", value: (r) => r.patient },
      { header: "Procedure", value: (r) => r.procedure },
      { header: "Fee", value: (r) => r.fee, as: "money", strong: true },
    ],
  },
  purchases: {
    title: "Everything bought",
    empty: "No purchases in this range.",
    wide: true,
    note: "Left is what remains of that batch now, whatever the dates above.",
    columns: [
      { header: "Date", value: (r) => r.date, as: "instant" },
      { header: "Supplier", value: (r) => r.supplier, under: (r) => r.invoice },
      { header: "Invoice", value: (r) => r.invoice, csvOnly: true },
      { header: "Product", value: (r) => r.product, under: (r) => (r.batch ? `Batch ${r.batch}` : "") },
      { header: "Batch", value: (r) => r.batch, csvOnly: true },
      { header: "Quantity", value: (r) => r.quantity, as: "number" },
      { header: "Left", value: (r) => r.remaining, as: "number" },
      { header: "Unit cost", value: (r) => r.unit_cost, as: "money" },
      { header: "Expenses and tax", value: (r) => r.extra, as: "money" },
      { header: "Total cost", value: (r) => r.total, as: "money", strong: true },
      { header: "Selling price", value: (r) => r.selling_price, as: "money" },
      { header: "Expiry", value: (r) => r.expiry, as: "day" },
    ],
  },
  expenses: {
    title: "Every expense",
    empty: "No expenses in this range.",
    columns: [
      { header: "Date", value: (r) => r.date, as: "day" },
      { header: "Description", value: (r) => r.description },
      { header: "Category", value: (r) => r.category, under: (r) => (r.in_profit ? "" : "Not counted in profit") },
      { header: "Counted in profit", value: (r) => (r.in_profit ? "Yes" : "No"), csvOnly: true },
      { header: "Paid to", value: (r) => r.paid_to },
      { header: "Paid by", value: (r) => cap(r.method) },
      { header: "Amount", value: (r) => r.amount, as: "money", strong: true },
    ],
  },
  patients: {
    title: "Patients registered",
    empty: "No patients registered in this range.",
    columns: [
      { header: "Registered", value: (r) => r.registered, as: "instant" },
      { header: "MR No", value: (r) => r.mr_no },
      { header: "Cath ID", value: (r) => r.cath_id },
      { header: "Name", value: (r) => r.name, strong: true },
      { header: "Gender", value: (r) => cap(r.gender) },
      { header: "Age", value: (r) => r.age },
      { header: "Guardian", value: (r) => r.guardian },
      { header: "Phone", value: (r) => r.phone },
      { header: "Doctor", value: (r) => r.doctor },
    ],
  },
  salaries: {
    title: "Salary slips",
    empty: "No salary slips for this range.",
    note: "Every slip whose pay period touches these dates. Money handed out, advances included, is on the Payroll tab.",
    columns: [
      { header: "Employee", value: (r) => r.employee },
      { header: "From", value: (r) => r.period_start, as: "day" },
      { header: "To", value: (r) => r.period_end, as: "day" },
      { header: "Basic", value: (r) => r.basic, as: "money" },
      { header: "Allowances and bonus", value: (r) => r.additions, as: "money" },
      { header: "Deductions", value: (r) => r.deductions, as: "money" },
      { header: "Advance", value: (r) => r.advance, as: "money" },
      { header: "Net", value: (r) => r.net, as: "money", strong: true },
      { header: "Status", value: (r) => label(PAYSLIP_STATUS_LABELS, r.status) },
      { header: "Paid on", value: (r) => r.paid_on, as: "day" },
    ],
  },
  attendance: {
    title: "Attendance register",
    empty: "No attendance recorded in this range.",
    columns: [
      { header: "Date", value: (r) => r.date, as: "day" },
      { header: "Employee", value: (r) => r.employee },
      { header: "Status", value: (r) => (r.status === "leave" ? "On leave" : cap(r.status)), strong: true },
      { header: "Shift", value: (r) => label(SHIFT_LABEL, r.shift) },
      { header: "Check-in", value: (r) => r.check_in, as: "time" },
      { header: "Check-out", value: (r) => r.check_out, as: "time" },
      { header: "Minutes late", value: (r) => r.minutes_late || null, as: "number" },
      { header: "Minutes early", value: (r) => r.minutes_early || null, as: "number" },
      { header: "Overtime", value: (r) => (r.overtime ? "Yes" : "") },
      { header: "Notes", value: (r) => r.notes },
    ],
  },
  leaves: {
    title: "Leaves",
    empty: "No leaves starting in this range.",
    columns: [
      { header: "Employee", value: (r) => r.employee },
      { header: "From", value: (r) => r.start, as: "day" },
      { header: "To", value: (r) => r.end, as: "day" },
      { header: "Type", value: (r) => cap(r.type) },
      { header: "Days", value: (r) => r.days, as: "number" },
      { header: "Half day", value: (r) => (r.half_day ? "Yes" : "") },
      { header: "Status", value: (r) => label(LEAVE_STATUS_LABEL, r.status), strong: true },
      { header: "Reason", value: (r) => r.reason },
    ],
  },
  rosters: {
    title: "Rosters",
    empty: "Nobody is on the roster in this range.",
    columns: [
      { header: "Date", value: (r) => r.date, as: "day" },
      { header: "Employee", value: (r) => r.employee },
      { header: "Shift", value: (r) => label(SHIFT_LABEL, r.shift), strong: true },
      { header: "Notes", value: (r) => r.notes },
    ],
  },
};

function csvColumns<R>(columns: Column<R>[]): CsvColumn<R>[] {
  return columns.map((c) => ({
    header: c.header,
    value: (r) => {
      const v = c.value(r);
      if (v === null || v === undefined || v === "") return "";
      if (c.as === "money") return Number(v).toFixed(2);
      if (c.as === "instant") return format(new Date(v), "yyyy-MM-dd");
      if (c.as === "time") return format(new Date(v), "HH:mm");
      return v;
    },
  }));
}

export function HospitalRecordReport<K extends HospitalRecordKind>({ kind, load, range, ui, formatMoney, cur }: {
  kind: K;
  load: HospitalReportsApi["records"];
  range: RecordRange;
  ui: MoreReportsUi;
  formatMoney: (n: number | string, c?: string) => string;
  cur: string;
}) {
  const { KPI, Toolbar, Empty } = ui;
  // The server answers with the rows of the kind it was asked for.
  const view = VIEWS[kind] as RecordView<HospitalRecordRows[K]>;
  const { data, error, loading } = useReport(
    () => load(kind, range) as Promise<HospitalRecords<K>>,
    `${kind}|${range.fromISO}|${range.toISO}`,
  );
  if (loading) return <Loading />;
  if (error || !data) return <Failed msg={error ?? "Could not load this report."} />;

  const rows = data.rows;
  const columns = view.columns.filter((c) => !c.csvOnly);
  const show = (c: Column<HospitalRecordRows[K]>, r: HospitalRecordRows[K]) => {
    const v = c.value(r);
    if (v === null || v === undefined || v === "") return "—";
    if (c.as === "money") return formatAmount(v, cur);
    if (c.as === "number") return formatQty(Number(v));
    if (c.as === "time") return fmtTime(v);
    return c.as ? fmtDate(v) : v;
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 grid-cols-2 md:grid-cols-5">
        {data.figures.map((f) => (
          <KPI key={f.label} label={f.label} value={f.money ? formatMoney(f.value, cur) : formatQty(f.value)} />
        ))}
      </div>
      <Toolbar title={view.title} rows={rows} columns={csvColumns(view.columns)} filename={`${kind}-${range.from}-to-${range.to}`} />
      <Card className={`shadow-card overflow-x-auto ${view.wide ? "records-wide" : ""}`}>
        {rows.length === 0 ? <Empty msg={view.empty} /> : (
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((c) => <TableHead key={c.header} className={isRight(c.as) ? "text-end" : ""}>{c.header}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  {columns.map((c) => {
                    const v = c.value(r);
                    const under = c.under?.(r);
                    return (
                      <TableCell
                        key={c.header}
                        className={`${isRight(c.as) ? "text-end tabular-nums" : ""} ${c.strong ? "font-semibold" : ""} ${
                          c.as === "money" && Number(v) < 0 ? "text-destructive" : ""
                        }`}
                      >
                        <span className={c.as ? "whitespace-nowrap" : ""}>{show(c, r)}</span>
                        {under ? <div className="whitespace-normal text-xs font-normal text-muted-foreground">{under}</div> : null}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      {data.count > rows.length && (
        <p className="text-xs text-muted-foreground">
          The newest {rows.length.toLocaleString()} of {data.count.toLocaleString()} are listed here and in the CSV. The figures
          above cover them all; choose fewer days to list the rest.
        </p>
      )}
      {view.note && <p className="text-xs text-muted-foreground">{view.note}</p>}
      {view.columns.some((c) => c.as === "money") && <p className="text-xs text-muted-foreground">Amounts in the list are in {cur}.</p>}
    </div>
  );
}
