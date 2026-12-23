/**
 * My earnings: what the signed-in person is owed and has been paid — their
 * wage, commission bill by bill, advances and payslips. Only ever their own;
 * the server finds the record from their login.
 * ⚠️ COPIED verbatim to the desktop app (`src/components/payroll/`).
 */
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, HandCoins } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useFormatMoney } from "@/hooks/useFormatMoney";
import { fmtDate } from "@/lib/date-format";
import { commissionLabel } from "@/lib/commission";
import { PAYMENT_TYPE_LABELS, type MyEarningsDto } from "@/lib/payroll";
import { SALARY_PERIOD_LABELS, todayISO } from "@/lib/salary-period";
import { payrollApi } from "@/components/payroll/payroll-api";
import { PayslipStatusBadge } from "@/components/payroll/PayrollDialogs";

const STEP = 50;

export function MyEarningsScreen({ currency, onOpenPayslip }: {
  currency: string;
  onOpenPayslip: (id: string) => void;
}) {
  const formatMoney = useFormatMoney();
  const money = (n: number) => formatMoney(n, currency);
  const [data, setData] = useState<MyEarningsDto | null | undefined>(undefined);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(STEP);

  const load = useCallback(async (on: string) => {
    setBusy(true);
    try {
      setData(await payrollApi.myEarnings(on));
      setFailed(null);
      setShown(STEP);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Couldn't load your earnings";
      setFailed(msg);
      toast.error(msg);
    }
    setBusy(false);
  }, []);
  useEffect(() => { void load(todayISO()); }, [load]);

  if (data === undefined) {
    return failed ? (
      <div className="py-12 text-center space-y-3">
        <p className="text-sm text-muted-foreground">{failed}</p>
        <Button variant="outline" onClick={() => void load(todayISO())} disabled={busy}>Try again</Button>
      </div>
    ) : <p className="py-12 text-center text-sm text-muted-foreground">Loading your earnings…</p>;
  }
  if (data === null) {
    return (
      <p className="mx-auto max-w-md py-12 text-center text-sm text-muted-foreground">
        Your login isn&apos;t linked to anyone on the payroll. The owner can link it under Payroll → Employees.
      </p>
    );
  }

  const e = data.employee;
  const cycle = e.salary_period === "custom" ? `every ${e.salary_period_days ?? 1} days` : SALARY_PERIOD_LABELS[e.salary_period].toLowerCase();
  const terms = e.is_salesman ? commissionLabel(e, money) : "";
  // Someone taken off commission still sees what earlier bills earned them.
  const onCommission = !!terms || data.commission !== 0 || data.commission_unpaid !== 0 || data.commission_lines.length > 0;
  const lines = data.commission_lines;
  const madeHere = lines.filter((l) => !l.returned).length;

  const row = (label: string, value: string, strong = false) => (
    <div className={`flex justify-between gap-3 ${strong ? "border-t pt-2 text-base font-semibold" : "text-sm"}`}>
      <span className={strong ? "" : "text-muted-foreground"}>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
  const tile = (label: string, value: string, note: string) => (
    <Card className="p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{note}</p>
    </Card>
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2"><HandCoins className="size-6 text-primary" /> My earnings</h1>
        <p className="text-sm text-muted-foreground">
          {e.name}
          {e.salary_amount > 0 ? ` · ${money(e.salary_amount)} paid ${cycle}` : ""}
          {terms ? ` · commission ${terms}` : ""}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {onCommission && tile("Commission today", money(data.commission_today), "From bills made today")}
        {onCommission && tile("Commission not paid yet", money(data.commission_unpaid), "Everything earned since your last paid payslip")}
        {tile("Waiting to be paid", money(data.awaiting_pay), "Payslips that are ready but not paid out")}
      </div>

      <Card className="p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold flex items-center gap-2">
              {data.period_label}
              {data.payslip_status && <PayslipStatusBadge status={data.payslip_status} />}
            </h2>
            <p className="text-xs text-muted-foreground">{fmtDate(data.period_start)} – {fmtDate(data.period_end)}</p>
          </div>
          <div className="flex gap-1">
            <Button variant="outline" size="icon" aria-label="Earlier pay period" disabled={busy} onClick={() => void load(data.prev_on)}><ChevronLeft className="size-4" /></Button>
            <Button variant="outline" size="icon" aria-label="Later pay period" disabled={busy || data.next_on > todayISO()} onClick={() => void load(data.next_on)}><ChevronRight className="size-4" /></Button>
          </div>
        </div>
        <div className="max-w-md space-y-1.5">
          {row("Wage", money(data.wage))}
          {onCommission && row("Commission", money(data.commission))}
          {data.extra_earnings > 0 && row("Other earnings", money(data.extra_earnings))}
          {data.deductions > 0 && row("Deductions", `−${money(data.deductions)}`)}
          {data.advances > 0 && row("Advances taken", `−${money(data.advances)}`)}
          {row(data.payslip_status === "paid" ? "Paid" : data.payslip_status === "finalized" ? "To be paid" : "So far", money(data.net_pay), true)}
        </div>
        {data.payslip_status !== "paid" && data.payslip_status !== "finalized" && (
          <p className="text-xs text-muted-foreground">An estimate. It can change until the payslip is finalized.</p>
        )}
      </Card>

      {onCommission && (
        <Card className="p-4 space-y-3">
          <div>
            <h2 className="font-semibold">Commission by bill</h2>
            <p className="text-sm text-muted-foreground">
              {lines.length === 0 ? "No bills in your name in this period." : `${madeHere} bill${madeHere === 1 ? "" : "s"} worth ${money(lines.reduce((s, l) => s + l.base, 0))} in ${data.period_label}.`}
            </p>
          </div>
          {lines.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead><TableHead>Bill</TableHead>
                  <TableHead className="text-end">Bill value</TableHead><TableHead className="text-end">Commission</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.slice(0, shown).map((l) => (
                  <TableRow key={l.sale_id}>
                    <TableCell className="whitespace-nowrap">{fmtDate(l.created_at)}</TableCell>
                    <TableCell>
                      {l.receipt_number ?? "—"}{l.customer_name ? ` · ${l.customer_name}` : ""}
                      {l.returned && <span className="text-muted-foreground"> · returned</span>}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">{money(l.base)}</TableCell>
                    <TableCell className="text-end tabular-nums font-medium">{money(l.commission)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {lines.length > shown && (
            <Button variant="outline" size="sm" onClick={() => setShown((n) => n + STEP)}>Show more ({lines.length - shown} left)</Button>
          )}
        </Card>
      )}

      <Card className="p-4 space-y-3">
        <h2 className="font-semibold">Payslips</h2>
        {data.payslips.length === 0 ? <p className="text-sm text-muted-foreground">No finished payslips yet.</p> : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Pay period</TableHead><TableHead>Status</TableHead>
                <TableHead className="text-end">Net pay</TableHead><TableHead>Paid on</TableHead><TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.payslips.map((s) => (
                <TableRow key={s.id}>
                  <TableCell>{s.period_label}</TableCell>
                  <TableCell><PayslipStatusBadge status={s.status} /></TableCell>
                  <TableCell className="text-end tabular-nums font-medium">{money(s.net_pay)}</TableCell>
                  <TableCell>{s.paid_on ? fmtDate(s.paid_on) : "—"}</TableCell>
                  <TableCell className="text-end"><Button variant="ghost" size="sm" onClick={() => onOpenPayslip(s.id)}>View</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <Card className="p-4 space-y-3">
        <h2 className="font-semibold">Advances and payments</h2>
        {data.payments.length === 0 ? <p className="text-sm text-muted-foreground">Nothing paid to you yet.</p> : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead><TableHead>Type</TableHead><TableHead>Payslip</TableHead><TableHead className="text-end">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.payments.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="whitespace-nowrap">{fmtDate(p.date)}</TableCell>
                  <TableCell>{PAYMENT_TYPE_LABELS[p.type]}{p.note ? <span className="text-muted-foreground"> · {p.note}</span> : null}</TableCell>
                  <TableCell>{p.payslip_label ?? "—"}</TableCell>
                  <TableCell className="text-end tabular-nums font-medium">{money(p.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
