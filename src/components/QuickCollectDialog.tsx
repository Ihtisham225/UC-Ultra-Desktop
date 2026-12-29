/**
 * Bulk payments, both ways on one sheet: "Receive" lists everyone who owes the
 * shop, "Pay" everyone the shop owes. Type each amount, Enter to the next, and
 * save the lot — instead of search, open, pay, close, search again for each.
 *
 * Each side keeps its own typed amounts, account and note, and Save only ever
 * saves the side on screen: money in and money out are never mixed in one go.
 *
 * Keys: search + Enter lands on the first match's amount; Enter on an amount
 * goes back to the search (when one was typed) or down to the next row;
 * ↑ / ↓ move between rows; Ctrl/Cmd+Enter saves.
 *
 * The host supplies the people and saves the payments (a server action on the
 * web, the offline store on the terminal).
 *
 * ⚠️ COPIED to the desktop (minus "use client") — change both.
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, CheckCircle2, ReceiptText, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DateInput } from "@/components/DateInput";
import { loadAccountOptions, type AccountOption } from "@/components/AccountPicker";
import { CustomerTypeBadge, CustomerTypeSelect } from "@/components/CustomerType";
import { useCustomerTypes } from "@/hooks/useCustomerTypes";
import { matchesCustomerType, partyInLedgerKey, type CustomerTypeFilter } from "@/lib/customer-type";
import { areaOptions } from "@/lib/party-location";
import { partyNumberLabel } from "@/lib/party-number";
import {
  checkRow, isEntered, sheetTotals, visiblePeople,
  type CollectDraft, type CollectEntry, type CollectOrder, type CollectPerson, type CollectResult, type CollectSide,
} from "@/lib/quick-collect";

export interface QuickCollectProps {
  open: boolean;
  onClose: () => void;
  /** Both sides; the sheet splits them. */
  people: CollectPerson[];
  /** Which side it opens on. */
  initialSide?: CollectSide;
  formatMoney: (n: number) => string;
  /** Saves each payment on its own; one that fails must not stop the rest. */
  save: (entries: CollectEntry[], sheet: { payment_date: string; notes: string | null }) => Promise<CollectResult[]>;
  /** Show one payment's receipt over the sheet. */
  onOpenReceipt: (receiptId: string) => void;
}

const NONE = "__none__";
const ALL = "__all__";
const BLANK: CollectDraft = { amount: "", discount: "" };
const NO_DRAFTS: Record<string, CollectDraft> = {};

const WORDS: Record<CollectSide, {
  tab: string; intro: string; account: string; note: string; owed: string; amount: string;
  box: (name: string) => string; empty: string; total: string;
}> = {
  receive: {
    tab: "Receive from customers",
    intro: "Type what each customer paid, then save them all together. Each one still gets its own receipt.",
    account: "Received into", note: "e.g. collected by Ali", owed: "Owes you", amount: "Received",
    box: (n) => `Received from ${n}`, empty: "Nobody owes you anything here.", total: "Receiving",
  },
  pay: {
    tab: "Pay suppliers",
    intro: "Type what you are paying each supplier, then save them all together. Each one still gets its own voucher.",
    account: "Paid from", note: "e.g. paid by Ali", owed: "You owe", amount: "Paid",
    box: (n) => `Paid to ${n}`, empty: "You don't owe anybody anything here.", total: "Paying out",
  },
};
/** Saved in small groups, so the count moves and a slow line can't time out the whole sheet. */
const GROUP = 10;

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

interface Saved { side: CollectSide; key: string; name: string; amount: number; receipt_id: string | null; receipt_number: string | null }

export function QuickCollectDialog(props: QuickCollectProps) {
  // Mounted only while open, so every sheet starts clean.
  return props.open ? <Sheet {...props} /> : null;
}

function Sheet({ onClose, people: everyone, initialSide = "receive", formatMoney, save, onOpenReceipt }: QuickCollectProps) {
  const [side, setSide] = useState<CollectSide>(initialSide);
  const words = WORDS[side];
  const people = useMemo(() => everyone.filter((p) => p.side === side), [everyone, side]);
  const [date, setDate] = useState(localToday);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountOf, setAccountOf] = useState<Record<CollectSide, string | null>>({ receive: null, pay: null });
  const [notesOf, setNotesOf] = useState<Record<CollectSide, string>>({ receive: "", pay: "" });
  const accountId = accountOf[side];
  const notes = notesOf[side];
  const [search, setSearch] = useState("");
  const [area, setArea] = useState("");
  /** Cloth shops: only wholesale or only retail customers. */
  const [kind, setKind] = useState<CustomerTypeFilter>("all");
  const { on: typed, typeOf } = useCustomerTypes();
  const [order, setOrder] = useState<CollectOrder>("name");
  const [draftsOf, setDraftsOf] = useState<Record<CollectSide, Record<string, CollectDraft>>>({ receive: NO_DRAFTS, pay: NO_DRAFTS });
  const drafts = draftsOf[side];
  const setDrafts = useCallback(
    (f: (d: Record<string, CollectDraft>) => Record<string, CollectDraft>) => setDraftsOf((all) => ({ ...all, [side]: f(all[side]) })),
    [side],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Saved[]>([]);
  const [progress, setProgress] = useState<{ done: number; of: number } | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  /** A payment keeps its id until it is saved, so trying again can't book it twice. */
  const requestIds = useRef(new Map<string, string>());
  const savingRef = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    void loadAccountOptions().then((list) => {
      if (!live) return;
      setAccounts(list);
      const first = (list.find((a) => a.type === "cash") ?? list[0])?.id ?? null;
      setAccountOf((cur) => ({ receive: cur.receive ?? first, pay: cur.pay ?? first }));
    });
    return () => { live = false; };
  }, []);

  const areas = useMemo(() => areaOptions(people.filter((p) => p.remaining > 0.001).map((p) => ({ city: p.area }))), [people]);
  const rows = useMemo(() => visiblePeople(
    typed && side === "receive" && kind !== "all" ? people.filter((p) => matchesCustomerType(kind, typeOf(partyInLedgerKey(p.key)))) : people,
    { search, area, order },
  ), [people, search, area, order, typed, side, kind, typeOf]);
  const totals = useMemo(() => sheetTotals(people, drafts), [people, drafts]);
  const savedHere = saved.filter((s) => s.side === side);
  const savedTotal = savedHere.reduce((a, s) => a + s.amount, 0);
  const busy = progress !== null;

  const change = useCallback((key: string, patch: Partial<CollectDraft>) => {
    setDrafts((d) => ({ ...d, [key]: { ...(d[key] ?? BLANK), ...patch } }));
    setErrors((e) => {
      if (!(key in e)) return e;
      const rest = { ...e };
      delete rest[key];
      return rest;
    });
  }, [setDrafts]);

  const typedOn = (s: CollectSide) => Object.values(draftsOf[s]).filter(isEntered).length;
  const switchTo = (s: CollectSide) => {
    if (busy || s === side) return;
    setSide(s);
    setSearch("");
    setArea("");
    searchRef.current?.focus();
  };

  const amountBoxes = () => Array.from(rootRef.current?.querySelectorAll<HTMLInputElement>("[data-collect='amount']") ?? []);
  const focusBox = (el: HTMLInputElement | null | undefined) => {
    if (!el) return;
    el.focus();
    el.select();
    el.scrollIntoView({ block: "nearest" });
  };

  const saveAll = async () => {
    // ⚠️ A second Ctrl+Enter lands before the button re-renders disabled.
    if (savingRef.current) return;
    if (!date) return void toast.error("Enter the date of these payments.");
    if (totals.problems.length) {
      const names = people.filter((p) => totals.problems.includes(p.key)).map((p) => p.name);
      return void toast.error(`Check the figures for ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}.`);
    }
    if (totals.count === 0) return void toast.error("Type at least one amount first.");

    const byKey = new Map(people.map((p) => [p.key, p]));
    const entries: CollectEntry[] = Object.entries(drafts)
      .filter(([, d]) => isEntered(d))
      .map(([key, d]) => {
        const c = checkRow(byKey.get(key)?.remaining ?? 0, d);
        if (!requestIds.current.has(key)) requestIds.current.set(key, crypto.randomUUID());
        return {
          key, amount: c.amount, discount: c.discount,
          account_id: d.account_id === undefined ? accountId : d.account_id,
          request_id: requestIds.current.get(key)!,
        };
      });

    savingRef.current = true;
    setProgress({ done: 0, of: entries.length });
    let failed = 0;
    try {
      for (let i = 0; i < entries.length; i += GROUP) {
        const group = entries.slice(i, i + GROUP);
        const results = await save(group, { payment_date: date, notes: notes.trim() || null }).catch((e: unknown) =>
          group.map((g): CollectResult => ({ key: g.key, ok: false, error: e instanceof Error ? e.message : "Could not be saved" })));
        const good = results.filter((r) => r.ok);
        const bad = results.filter((r) => !r.ok);
        failed += bad.length;
        for (const r of good) requestIds.current.delete(r.key);
        setSaved((s) => [
          ...good.map((r) => ({
            side,
            key: r.key,
            name: byKey.get(r.key)?.name ?? "",
            amount: group.find((g) => g.key === r.key)?.amount ?? 0,
            receipt_id: r.receipt_id ?? null,
            receipt_number: r.receipt_number ?? null,
          })),
          ...s,
        ]);
        // What saved leaves the sheet; what didn't stays typed, with the reason.
        setDrafts((d) => {
          const rest = { ...d };
          for (const r of good) delete rest[r.key];
          return rest;
        });
        setErrors((e) => ({ ...e, ...Object.fromEntries(bad.map((r) => [r.key, r.error ?? "Could not be saved"])) }));
        setProgress({ done: Math.min(i + GROUP, entries.length), of: entries.length });
      }
    } finally {
      savingRef.current = false;
      setProgress(null);
    }
    const ok = entries.length - failed;
    if (ok) toast.success(`${ok} payment${ok === 1 ? "" : "s"} saved`);
    if (failed) toast.error(`${failed} could not be saved — the reason is under each name.`);
    setSearch("");
    // ⚠️ The search box is never disabled while saving, or this focus is lost.
    searchRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      void saveAll();
      return;
    }
    const target = e.target as HTMLElement;
    const box = target.dataset?.collect;
    if (target === searchRef.current) {
      if (e.key === "Enter" || e.key === "ArrowDown") {
        e.preventDefault();
        focusBox(amountBoxes()[0]);
      }
      return;
    }
    if (box !== "amount" && box !== "discount") return;
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step && e.key !== "Enter") return;
    e.preventDefault();
    if (e.key === "Enter" && search.trim()) {
      setSearch("");
      searchRef.current?.focus();
      return;
    }
    const amounts = amountBoxes();
    const at = amounts.findIndex((b) => b.dataset.key === target.dataset.key);
    const next = amounts[at + (step || 1)];
    if (next) focusBox(next);
    else if (step !== 1) searchRef.current?.focus();
  };

  const close = () => {
    if (busy) return;
    if (typedOn("receive") + typedOn("pay") > 0) setConfirmClose(true);
    else onClose();
  };

  return (
    <>
      <Dialog open onOpenChange={(o) => { if (!o) close(); }}>
        <DialogContent
          data-enter-chain="off"
          className="max-w-5xl h-[92vh] flex flex-col gap-3 overflow-hidden"
          onOpenAutoFocus={(e) => { e.preventDefault(); searchRef.current?.focus(); }}
          onInteractOutside={(e) => e.preventDefault()}
          onKeyDown={onKeyDown}
        >
          <DialogHeader>
            <DialogTitle>Bulk payments</DialogTitle>
            <p className="text-sm text-muted-foreground">{words.intro}</p>
          </DialogHeader>

          <div role="group" aria-label="Receive or pay" className="grid grid-cols-2 gap-1 rounded-lg border bg-muted/40 p-1">
            {(["receive", "pay"] as const).map((s) => {
              const Icon = s === "receive" ? ArrowDownLeft : ArrowUpRight;
              const typed = s === side ? 0 : typedOn(s);
              return (
                <Button
                  key={s} type="button" size="sm" variant={s === side ? "default" : "ghost"}
                  aria-pressed={s === side} disabled={busy} onClick={() => switchTo(s)}
                >
                  <Icon className="size-4 me-1.5" /> {WORDS[s].tab}
                  {typed > 0 && <span className="ms-1.5 text-xs text-warning">{typed} not saved</span>}
                </Button>
              );
            })}
          </div>

          <div className="grid gap-2 grid-cols-2 md:grid-cols-4">
            <div className="space-y-1">
              <Label className="text-xs">Date</Label>
              <DateInput value={date} onChange={(e) => setDate(e.target.value)} className="h-9" disabled={busy} />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{words.account}</Label>
              <AccountSelect accounts={accounts} value={accountId} onChange={(id) => setAccountOf((a) => ({ ...a, [side]: id }))} disabled={busy} className="h-9" label={words.account} />
            </div>
            <div className="space-y-1 col-span-2">
              <Label className="text-xs">Note for all (optional)</Label>
              <Input value={notes} onChange={(e) => setNotesOf((n) => ({ ...n, [side]: e.target.value }))} maxLength={500} placeholder={words.note} className="h-9" disabled={busy} />
            </div>
          </div>

          {accounts.length > 0 && (accountId === null || Object.values(drafts).some((d) => isEntered(d) && d.account_id === null)) && (
            <p role="status" className="flex items-start gap-1.5 text-xs text-warning">
              <AlertTriangle className="size-3.5 shrink-0 mt-px" />
              <span>Payments with &quot;No account&quot; won&apos;t show in any account&apos;s history or balance.</span>
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-52">
              <Search className="absolute start-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input
                ref={searchRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name, phone or ID, then Enter"
                aria-label="Find a person"
                className="h-9 ps-8"
              />
            </div>
            {side === "receive" && <CustomerTypeSelect value={kind} onChange={setKind} />}
            {areas.length > 0 && (
              <Select value={area || ALL} onValueChange={(v) => setArea(v === ALL ? "" : v)} disabled={busy}>
                <SelectTrigger className="h-9 w-44" aria-label="Area"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All areas</SelectItem>
                  {areas.map((a) => <SelectItem key={a.key} value={a.key}>{a.label} ({a.count})</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            <Select value={order} onValueChange={(v) => setOrder(v as CollectOrder)} disabled={busy}>
              <SelectTrigger className="h-9 w-40" aria-label="Order"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="name">By name</SelectItem>
                <SelectItem value="area">By area</SelectItem>
                <SelectItem value="largest">Largest first</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div ref={rootRef} className="flex-1 min-h-0 overflow-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 z-10 bg-muted text-xs text-muted-foreground">
                <tr>
                  <th className="p-2 text-start font-medium">{side === "pay" ? "Supplier" : "Customer"}</th>
                  <th className="p-2 text-end font-medium">{words.owed}</th>
                  <th className="p-2 text-start font-medium w-44">{words.amount}</th>
                  <th className="p-2 text-start font-medium w-28">Discount</th>
                  <th className="p-2 text-end font-medium">Left after</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <Row
                    key={p.key}
                    person={p}
                    draft={drafts[p.key] ?? BLANK}
                    error={errors[p.key]}
                    accounts={accounts}
                    accountId={accountId}
                    disabled={busy}
                    boxLabel={words.box(p.name)}
                    formatMoney={formatMoney}
                    onChange={change}
                  />
                ))}
              </tbody>
            </table>
            {rows.length === 0 && (
              <p className="p-8 text-center text-sm text-muted-foreground">
                {search.trim() ? "Nobody on this side of the ledger matches that." : words.empty}
              </p>
            )}
          </div>

          {savedHere.length > 0 && (
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CheckCircle2 className="size-3.5 text-success" />
                {savedHere.length} saved · {formatMoney(savedTotal)}. Click one for its receipt.
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {savedHere.map((s, i) => (
                  <Button
                    key={`${s.key}-${i}`} type="button" size="sm" variant="outline" className="h-7 shrink-0 text-xs"
                    disabled={!s.receipt_id}
                    onClick={() => s.receipt_id && onOpenReceipt(s.receipt_id)}
                  >
                    <ReceiptText className="size-3 me-1" />
                    {s.name} · {formatMoney(s.amount)}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
            <div>
              <div className="text-xs text-muted-foreground">
                {words.total} · {totals.count} payment{totals.count === 1 ? "" : "s"} typed
                {totals.discount > 0 ? ` · ${formatMoney(totals.discount)} discount` : ""}
              </div>
              <div className="text-xl font-bold tabular-nums" data-testid="collect-total">{formatMoney(totals.amount)}</div>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={close} disabled={busy}>Close</Button>
              <Button type="button" onClick={() => void saveAll()} disabled={busy || totals.count === 0} title="Ctrl + Enter">
                {progress ? `Saving ${progress.done} of ${progress.of}…` : totals.count ? `Save ${totals.count} payment${totals.count === 1 ? "" : "s"}` : "Save payments"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title="Close without saving?"
        description={"The payments you typed are not saved yet."}
        confirmLabel="Close without saving"
        variant="default"
        onConfirm={() => { setConfirmClose(false); onClose(); }}
      />
    </>
  );
}

function AccountSelect({ accounts, value, onChange, disabled, className, label }: {
  accounts: AccountOption[]; value: string | null; onChange: (id: string | null) => void; disabled?: boolean; className?: string; label: string;
}) {
  return (
    <Select value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? null : v)} disabled={disabled}>
      <SelectTrigger className={className} aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent>
        {accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
        <SelectItem value={NONE}>No account</SelectItem>
      </SelectContent>
    </Select>
  );
}

const Row = memo(function Row({ person: p, draft, error, accounts, accountId, disabled, boxLabel, formatMoney, onChange }: {
  person: CollectPerson;
  draft: CollectDraft;
  error?: string;
  accounts: AccountOption[];
  accountId: string | null;
  disabled: boolean;
  boxLabel: string;
  formatMoney: (n: number) => string;
  onChange: (key: string, patch: Partial<CollectDraft>) => void;
}) {
  const entered = isEntered(draft);
  const check = entered ? checkRow(p.remaining, draft) : null;
  const problem = error ?? check?.error ?? null;
  const box = { "data-key": p.key, disabled, inputMode: "decimal" as const, autoComplete: "off" };
  return (
    <tr className={`border-t ${entered ? "bg-primary/5" : ""}`}>
      <td className="p-2 align-top">
        <div className="font-medium">
          {p.name}
          <CustomerTypeBadge partyId={partyInLedgerKey(p.key)} className="ms-1.5" />
          {p.party_number ? <span className="ms-1.5 text-xs font-normal tabular-nums text-muted-foreground">{partyNumberLabel(p.party_number)}</span> : null}
        </div>
        <div className="text-xs text-muted-foreground">{[p.area, p.phone].filter(Boolean).join(" · ")}</div>
        {problem && <div className="text-xs text-destructive" role="alert">{problem}</div>}
      </td>
      <td className="p-2 text-end align-top tabular-nums">
        {p.remaining > 0.001 ? (
          <button
            type="button" tabIndex={-1} disabled={disabled}
            className="underline decoration-dotted underline-offset-4 hover:text-primary"
            title="Paid in full — fill this amount in"
            onClick={() => onChange(p.key, { amount: String(p.remaining), discount: "" })}
          >
            {formatMoney(p.remaining)}
          </button>
        ) : <span className="text-muted-foreground">Nothing owed</span>}
      </td>
      <td className="p-2 align-top">
        <Input
          {...box} data-collect="amount" aria-label={boxLabel}
          value={draft.amount} onChange={(e) => onChange(p.key, { amount: e.target.value })}
          className="h-8 tabular-nums"
        />
        {entered && accounts.length > 1 && (
          <AccountSelect
            accounts={accounts} disabled={disabled} label={`Account for ${p.name}`}
            value={draft.account_id === undefined ? accountId : draft.account_id}
            onChange={(id) => onChange(p.key, { account_id: id })}
            className="mt-1 h-7 text-xs"
          />
        )}
      </td>
      <td className="p-2 align-top">
        <Input
          {...box} data-collect="discount" aria-label={`Discount for ${p.name}`}
          value={draft.discount} onChange={(e) => onChange(p.key, { discount: e.target.value })}
          className="h-8 tabular-nums"
        />
      </td>
      <td className="p-2 text-end align-top tabular-nums">
        {check && !check.error && (
          check.advance > 0
            ? <span className="text-warning">{formatMoney(check.advance)} advance</span>
            : <span className={check.left === 0 ? "text-success" : ""}>{formatMoney(check.left)}</span>
        )}
      </td>
    </tr>
  );
});
