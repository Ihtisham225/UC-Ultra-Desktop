/**
 * Reports → Cheques → Statement: find cheques by person, by number or by date,
 * with every payment made on each, and print it for the person who paid.
 *
 * ⚠️ COPIED verbatim to the desktop (minus "use client") — change both.
 */
import { useMemo, useState } from "react";
import { Download, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCustomerTypeFilter } from "@/components/CustomerType";
import { PartySelect } from "@/components/PartySelect";
import { Failed, Loading, useReport, type MoreReportProps } from "@/components/reports/MoreReports";
import { useShop } from "@/contexts/ShopContext";
import {
  NO_NAME, buildChequeStatementHtml, chequeCsvRows, chequePeople, chequeStory, chequeTotals, findCheques, totalLines,
  type ChequeCsvRow, type ChequeStateFilter, type ChequeStatementRow, type ChequeWay,
} from "@/lib/cheque-statement";
import { downloadCsv, type CsvColumn } from "@/lib/csv";
import { fmtDate } from "@/lib/date-format";
import { partyNumberLabel } from "@/lib/party-number";
import { printReceipt } from "@/lib/print-receipt";

const NONE: ChequeStatementRow[] = [];
const STATE_TONE = { waiting: "text-warning", part: "text-warning", paid: "text-success", cleared: "text-success", bounced: "text-destructive" } as const;

const CSV: CsvColumn<ChequeCsvRow>[] = [
  { header: "Cheque number", value: (r) => r.cheque.number },
  { header: "Bank", value: (r) => r.cheque.bank ?? "" },
  { header: "Cheque date", value: (r) => r.cheque.cheque_date },
  { header: "Person", value: (r) => r.cheque.party },
  { header: "Received / given", value: (r) => (r.cheque.direction === "received" ? "Received" : "Given") },
  { header: "Cheque amount", value: (r) => r.cheque.amount.toFixed(2) },
  { header: "Status", value: (r) => r.state },
  { header: "Paid on", value: (r) => r.line?.date ?? "" },
  { header: "Paid by", value: (r) => r.line?.label ?? "" },
  { header: "Note", value: (r) => r.line?.note ?? "" },
  { header: "Paid", value: (r) => r.line?.amount?.toFixed(2) ?? "" },
  { header: "Left", value: (r) => (r.line ? r.line.left : r.cheque.amount).toFixed(2) },
];

export function ChequeStatement({ api, ui, fromDate, toDate, formatMoney, cur }: MoreReportProps) {
  const { Empty } = ui;
  const { currentShop } = useShop();
  const { data, error, loading } = useReport(() => api.chequeStatement!(), "all");
  const types = useCustomerTypeFilter();
  const [pickedPerson, setPerson] = useState("");
  const [pickedCheque, setCheque] = useState("");
  const [way, setWay] = useState<ChequeWay>("all");
  const [state, setState] = useState<ChequeStateFilter>("all");
  // Null until chosen: one person or one cheque opens on its whole history,
  // everyone's on the page's dates.
  const [dates, setDates] = useState<"all" | "range" | null>(null);

  const { matchParty } = types;
  const every = useMemo(() => (data ?? NONE).filter((r) => matchParty(r.party_id)), [data, matchParty]);
  const { keyOf, people } = useMemo(() => chequePeople(every), [every]);
  // The customer type filter can take away the one that was picked.
  const person = people.some((p) => p.id === pickedPerson) ? pickedPerson : "";
  const cheque = every.some((r) => r.id === pickedCheque) ? pickedCheque : "";
  const range = (dates ?? (person || cheque ? "all" : "range")) === "range" ? { from: fromDate, to: toDate } : null;
  const rows = findCheques(every, keyOf, { person, cheque, way, state, range });

  if (loading) return <Loading />;
  if (error) return <Failed msg={error} />;

  const money = (n: number) => formatMoney(n, cur);
  const only = new Set(rows.map(keyOf));
  // One person's cheques, whether picked by name or by the cheque.
  const whose = only.size === 1 ? people.find((p) => p.id === [...only][0]) ?? null : null;
  const heading = whose && whose.name !== NO_NAME && (person || cheque) ? whose : null;
  const chequeOptions = [...every]
    .filter((r) => !person || keyOf(r) === person)
    .sort((a, b) => b.cheque_date.localeCompare(a.cheque_date))
    .map((r) => ({ id: r.id, name: `#${r.number}${r.bank ? ` · ${r.bank}` : ""}`, phone: `${person ? fmtDate(r.cheque_date) : r.party || NO_NAME} · ${money(r.amount)}` }));

  const print = (paper: "a4" | "roll") => {
    const html = buildChequeStatementHtml({ shop: { name: currentShop?.name ?? "", phone: currentShop?.phone, address: currentShop?.address }, currency: cur, rows, person: heading, range });
    void printReceipt("payment", html, paper).catch((e) => toast.error(e instanceof Error ? e.message : "Could not print"));
  };
  const sums = (["received", "issued"] as const).map((d) => ({ d, t: chequeTotals(rows, d) })).filter(({ t }) => t.count > 0);

  return (
    <div className="space-y-4">
      <Card className="shadow-card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <PartySelect
            className="h-9 w-full sm:w-72" value={person} options={people} emptyLabel="Everyone" placeholder="Search a customer or supplier"
            onChange={(id) => { setPerson(id); setCheque(""); setDates(null); }}
          />
          <PartySelect
            className="h-9 w-full sm:w-72" value={cheque} options={chequeOptions} emptyLabel="All cheques" placeholder="Search a cheque"
            searchPlaceholder="Search by cheque number, bank or name…"
            onChange={(id) => { setCheque(id); setDates(null); }}
          />
          <Select value={range ? "range" : "all"} onValueChange={(v) => setDates(v as "all" | "range")}>
            <SelectTrigger className="h-9 w-full sm:w-72" aria-label="Cheque dates"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="range">Dated {fmtDate(fromDate)} – {fmtDate(toDate)}</SelectItem>
              <SelectItem value="all">All dates</SelectItem>
            </SelectContent>
          </Select>
          {!cheque && (
            <>
              <Select value={way} onValueChange={(v) => setWay(v as ChequeWay)}>
                <SelectTrigger className="h-9 w-[calc(50%-0.25rem)] sm:w-48" aria-label="Received or given"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Both ways</SelectItem>
                  <SelectItem value="received">Received</SelectItem>
                  <SelectItem value="issued">Given</SelectItem>
                </SelectContent>
              </Select>
              <Select value={state} onValueChange={(v) => setState(v as ChequeStateFilter)}>
                <SelectTrigger className="h-9 w-[calc(50%-0.25rem)] sm:w-44" aria-label="Status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Any status</SelectItem>
                  <SelectItem value="open">Money still left</SelectItem>
                  <SelectItem value="paid">Paid or cleared</SelectItem>
                  <SelectItem value="bounced">Bounced</SelectItem>
                </SelectContent>
              </Select>
            </>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-semibold">
              {heading ? heading.name : "Cheque statement"}
              {heading?.party_number ? <span className="ms-1.5 text-xs font-normal text-muted-foreground">{partyNumberLabel(heading.party_number)}</span> : null}
            </h3>
            <p className="text-xs text-muted-foreground">
              {rows.length} {rows.length === 1 ? "cheque" : "cheques"}, {range ? `dated ${fmtDate(range.from)} – ${fmtDate(range.to)}` : "all dates"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button size="sm" variant="outline" disabled={!rows.length} onClick={() => downloadCsv("cheque_statement", chequeCsvRows(rows), CSV)}><Download className="size-3.5 me-1.5" />CSV</Button>
            <Button size="sm" variant="outline" disabled={!rows.length} onClick={() => print("roll")}><Printer className="size-3.5 me-1.5" />Print 80mm</Button>
            <Button size="sm" disabled={!rows.length} onClick={() => print("a4")}><Printer className="size-3.5 me-1.5" />Print A4</Button>
          </div>
        </div>
        {sums.map(({ d, t }) => (
          <div key={d} className="flex flex-wrap gap-x-6 gap-y-1 rounded-md bg-muted/50 px-3 py-2 text-sm">
            {sums.length > 1 && <span className="font-medium">{d === "received" ? "Received" : "Given"}</span>}
            {totalLines(t).map((l) => (
              <span key={l.label}><span className="text-muted-foreground">{l.label}</span> <span className={`tabular-nums ${l.strong ? "font-semibold" : ""}`}>{money(l.amount)}</span></span>
            ))}
          </div>
        ))}
      </Card>

      {rows.length === 0 ? (
        <Card className="shadow-card p-4"><Empty msg={range ? "No cheques dated in this range." : "No cheques match."} /></Card>
      ) : rows.map((c) => {
        const s = chequeStory(c, money);
        return (
          <Card key={c.id} className="shadow-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold">Cheque #{c.number}{c.bank ? <span className="font-normal text-muted-foreground"> · {c.bank}</span> : null}</div>
                <div className="text-xs text-muted-foreground">
                  {c.direction === "received" ? "From" : "To"} {c.party || NO_NAME} · dated {fmtDate(c.cheque_date)}
                </div>
              </div>
              <div className="text-end">
                <div className="font-semibold tabular-nums">{money(c.amount)}</div>
                <div className={`text-xs ${STATE_TONE[s.state]}`}>{s.stateLabel}</div>
              </div>
            </div>
            {s.lines.length > 0 && (
              <div className="mt-2 overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead><TableHead>Paid by</TableHead>
                      <TableHead className="text-right">Amount</TableHead><TableHead className="text-right">Left</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {s.lines.map((l) => (
                      <TableRow key={l.key}>
                        <TableCell className="text-xs whitespace-nowrap">{l.date ? fmtDate(l.date) : "—"}</TableCell>
                        <TableCell>{l.label}{l.note && <div className="text-xs text-muted-foreground">{l.note}</div>}</TableCell>
                        <TableCell className="text-right tabular-nums">{l.amount === null ? "—" : money(l.amount)}</TableCell>
                        <TableCell className="text-right tabular-nums">{money(l.left)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </Card>
        );
      })}
      <p className="text-xs text-muted-foreground">
        Dates go by the date written on the cheque. Notes typed on a payment are printed too.
      </p>
    </div>
  );
}
