/**
 * The lower half of a ledger's Details dialog: the person's account entry by
 * entry, and the same account bill by bill (where a row is edited or deleted).
 *
 * The entries are the SAME statement "View ledger" shows (lib/person-ledger +
 * StatementTable). Details used to open on the bills alone, so a payment or
 * added debt seen in the ledger was nowhere on it, and a bill that had later
 * debt added to it read as a bill of the larger sum (Talha Enterprises, bill
 * 92459: 319,072 shown as 970,372).
 *
 * ⚠️ COPIED VERBATIM to the desktop app; each app feeds it its own rows.
 */
import { useMemo, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { StatementTable } from "@/components/PersonLedgerDialog";
import { CorrectEntryDialog, toCorrect, useSharedKhata, type EntryToCorrect } from "@/components/SharedKhata";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fmtDate } from "@/lib/date-format";
import { formatMoney } from "@/lib/format";
import { entryLocked, withChanges, type KhataLock } from "@/lib/khata-requests";
import { buildLedgerStatement, type StatementDebt, type StatementPayment, type StatementSide } from "@/lib/person-ledger";

export interface LedgerDetailBill {
  id: string;
  label: string;
  note: string | null;
  created_at: string;
  /** What the row stands at: the bill plus any debt added to it later. */
  amount: number;
  paid: number;
}

const NO_LOCKS: KhataLock[] = [];
const r2 = (n: number) => Math.round(n * 100) / 100;

export function LedgerDetails({
  bills,
  debts,
  payments,
  error,
  side,
  currency,
  onEdit,
  onDelete,
  onOpenBill,
  locks = NO_LOCKS,
  person = "",
  canCorrect = false,
  onChanged,
}: {
  /** This ledger's own rows, oldest first. */
  bills: LedgerDetailBill[];
  /** Every khata row of the person, both directions. */
  debts: StatementDebt[];
  /** Every entry against those rows; null while loading. */
  payments: StatementPayment[] | null;
  error?: string | null;
  side: StatementSide;
  currency: string;
  onEdit?: (id: string) => void;
  onDelete?: (id: string) => void;
  onOpenBill?: (bill: { sale_id: string | null; purchase_id: string | null }) => void;
  /** The khatas shared with the person they are about: no Edit or Delete there, but Correct. */
  locks?: KhataLock[];
  person?: string;
  canCorrect?: boolean;
  onChanged?: () => void;
}) {
  const [turn, setTurn] = useState(0);
  const [correcting, setCorrecting] = useState<EntryToCorrect | null>(null);
  const { lock, requests } = useSharedKhata(debts, locks, turn);
  const partyOf = new Map(debts.map((d) => [d.id, d.party_id]));
  const open = (b: LedgerDetailBill) => !entryLocked(locks, partyOf.get(b.id), b.created_at);
  const m = (n: number) => formatMoney(n, currency);
  const st = useMemo(() => (payments ? buildLedgerStatement(debts, payments, side) : null), [debts, payments, side]);
  const entries = useMemo(() => (st ? withChanges([...st.lines].reverse(), requests) : []), [st, requests]);

  const added = new Map<string, number>();
  for (const p of payments ?? []) {
    if (p.kind === "increase") added.set(p.debt_id, r2((added.get(p.debt_id) ?? 0) + Number(p.amount)));
  }
  const anyAdded = bills.some((b) => (added.get(b.id) ?? 0) > 0);
  // Added up from the OLDEST bill forward, so each row reads "this bill and
  // everything before it" and the newest (shown first) is the whole balance.
  const rows = bills.reduce<(LedgerDetailBill & { more: number; own: number; remaining: number; upTo: number })[]>((out, b) => {
    const remaining = Math.max(0, r2(b.amount - b.paid));
    const more = added.get(b.id) ?? 0;
    out.push({ ...b, more, own: r2(b.amount - more), remaining, upTo: r2((out[out.length - 1]?.upTo ?? 0) + remaining) });
    return out;
  }, []).reverse();

  const waiting = error
    ? <p className="py-6 text-center text-sm text-destructive">{error}</p>
    : <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>;

  return (
    <Tabs defaultValue="entries" className="border-t pt-4">
      <TabsList>
        <TabsTrigger value="entries">All entries{st ? ` (${st.lines.length})` : ""}</TabsTrigger>
        <TabsTrigger value="bills">Bill by bill ({bills.length})</TabsTrigger>
      </TabsList>

      <TabsContent value="entries" className="space-y-2">
        <p className="text-xs text-muted-foreground">
          The same entries as View ledger, newest first, with the balance after each line.
          {debts.length > bills.length && " Both sides of this person's account are included, so the last balance is the net of the two."}
        </p>
        {!st ? waiting : (
          <div className="rounded-lg border overflow-x-auto">
            <StatementTable lines={entries} side={side} currency={currency} onOpenBill={onOpenBill} onCorrect={lock && canCorrect ? (l) => setCorrecting(toCorrect(l, side)) : undefined} />
          </div>
        )}
      </TabsContent>

      <TabsContent value="bills" className="space-y-2">
        <p className="text-xs text-muted-foreground">
          What is still owed on each bill. A payment clears the oldest bill first, and shows here only as what is paid on it.
        </p>
        {!payments ? waiting : (
          <div className="rounded-lg border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Bill</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  {anyAdded && <TableHead className="text-right" title="Debt added to this ledger later, kept on this bill">Added later</TableHead>}
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Remaining</TableHead>
                  <TableHead className="text-right" title="This bill's remaining plus every older bill's">Owed up to here</TableHead>
                  {(onEdit || onDelete) && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="min-w-32">
                      <div className="font-medium">{b.label}</div>
                      {/* "Sale 92459" under "Bill 92459" says nothing new. */}
                      {b.note && !/^(sale|purchase)\s+\S+$/i.test(b.note.trim()) && <div className="text-xs text-muted-foreground break-words">{b.note}</div>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{fmtDate(b.created_at)}</TableCell>
                    <TableCell className="text-right tabular-nums">{m(b.own)}</TableCell>
                    {anyAdded && <TableCell className="text-right tabular-nums">{b.more > 0 ? `+${m(b.more)}` : "—"}</TableCell>}
                    <TableCell className="text-right tabular-nums">{m(b.paid)}</TableCell>
                    <TableCell className="text-right tabular-nums font-medium">{m(b.remaining)}</TableCell>
                    <TableCell className="text-right tabular-nums font-semibold text-primary">{m(b.upTo)}</TableCell>
                    {(onEdit || onDelete) && (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          {onEdit && open(b) && (
                            <Button variant="ghost" size="icon" className="size-8" onClick={() => onEdit(b.id)} title="Edit">
                              <Pencil className="size-4" />
                            </Button>
                          )}
                          {onDelete && open(b) && (
                            <Button variant="ghost" size="icon" className="size-8 text-destructive" onClick={() => onDelete(b.id)} title="Delete">
                              <Trash2 className="size-4" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </TabsContent>
      <CorrectEntryDialog entry={correcting} person={person} live={!!lock?.live} currency={currency} onClose={() => setCorrecting(null)}
        onDone={() => { setCorrecting(null); setTurn((n) => n + 1); onChanged?.(); }} />
    </Tabs>
  );
}
