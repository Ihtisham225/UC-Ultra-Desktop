/**
 * A khata shared with the person it is about: what they ask the store, what the
 * store asks them, and the form that replaces Edit and Delete there.
 *
 * ⚠️ COPIED VERBATIM to the desktop app. The server side is lib/khata-lock.
 */
import { useEffect, useRef, useState } from "react";
import { AlertTriangle, BellRing, Check, History, Smartphone, X } from "lucide-react";
import { toast } from "sonner";
import { AccountPicker } from "@/components/AccountPicker";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DateInput } from "@/components/DateInput";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { fmtDate } from "@/lib/date-format";
import { formatMoney } from "@/lib/format";
import { khataApi } from "@/lib/khata-api";
import { entryLocked, MAX_REASON, waitsForPerson, waitsForStore, type KhataLock, type KhataRequestDto, type PersonAsking } from "@/lib/khata-requests";
import type { RemindEvery, ReminderState } from "@/lib/own-khata";

export function SharedBadge({ className = "" }: { className?: string }) {
  return (
    <Badge variant="outline" className={"gap-1 text-[10px] " + className} title="They see this ledger in their phone app, so its entries are corrected, not edited or deleted">
      <Smartphone className="size-3" /> Shared
    </Badge>
  );
}

const ANSWERS: Record<string, string> = { accepted: "they accepted it", rejected: "they rejected it", waiting: "waiting for them to accept" };

/** What was changed or said about one line, under it. */
export function LineChanges({ changes, currency, onCancel }: { changes: KhataRequestDto[]; currency: string; onCancel?: (r: KhataRequestDto) => void }) {
  const m = (n: number) => formatMoney(n, currency);
  return (
    <ul className="mt-1 space-y-0.5 text-xs">
      {changes.map((r) => (
        <li key={r.id} className={r.status === "waiting" ? "text-warning" : "text-muted-foreground"}>
          {r.kind === "correction" ? (
            <>
              {r.status === "waiting" ? "Change asked" : r.status === "rejected" ? "Change refused" : "Corrected"} {fmtDate(r.created_at)}:{" "}
              {r.old_date ? `date ${fmtDate(r.old_date)} → ${fmtDate(r.date)}` : null}
              {r.old_date && r.old_amount !== r.amount ? ", " : null}
              {r.old_amount !== r.amount ? `${m(r.old_amount ?? 0)} → ${m(r.amount)}` : null}
              {r.status !== "done" && ` (${ANSWERS[r.status] ?? r.status})`}
              {r.note && ` · ${r.note}`}
              {r.answer && ` · They said: ${r.answer}`}
              {r.status === "waiting" && onCancel && (
                <button type="button" className="ms-2 underline underline-offset-2" onClick={() => onCancel(r)}>Take back</button>
              )}
            </>
          ) : (
            <>
              They said this is not right ({fmtDate(r.created_at)}): {r.note}
              {r.status === "accepted" ? " · Corrected" : r.status === "rejected" ? ` · You answered: ${r.answer ?? ""}` : " · waiting for your answer"}
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * Everything waiting for an answer, at the top of the page. Draws nothing when
 * there is nothing.
 */
export function KhataRequestsCard({ currency, canAnswer, craft = false, again = 0, onChanged, onOpen }: {
  currency: string;
  canAnswer: boolean;
  /** A handicraft shop writes how it was paid, not a money account. */
  craft?: boolean;
  /** Reads the list again when it changes. */
  again?: unknown;
  onChanged?: () => void;
  /** Opens the person's ledger. */
  onOpen?: (r: KhataRequestDto) => void;
}) {
  const [rows, setRows] = useState<KhataRequestDto[]>([]);
  const [asking, setAsking] = useState<PersonAsking[]>([]);
  const [turn, setTurn] = useState(0);
  const [asked, setAsked] = useState<{ r: KhataRequestDto; accept: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    khataApi.list().then((l) => { if (live) setRows(l); }, () => {});
    khataApi.asking().then((l) => { if (live) setAsking(l); }, () => {});
    return () => { live = false; };
  }, [again, turn]);
  const changed = () => { setTurn((n) => n + 1); onChanged?.(); };
  const mine = rows.filter(waitsForStore), theirs = rows.filter(waitsForPerson);
  if (!rows.length && !asking.length) return null;
  const m = (n: number) => formatMoney(n, currency);
  const name = (r: KhataRequestDto) => (onOpen
    ? <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => onOpen(r)}>{r.person}</button>
    : <span className="font-medium">{r.person}</span>);
  return (
    <Card className="max-h-96 divide-y overflow-y-auto" aria-label="Waiting for an answer">
      {asking.map((a) => <AskingRow key={a.id} a={a} canAnswer={canAnswer} onDone={changed} />)}
      {mine.length > 0 && <div className="px-4 py-2 text-sm font-semibold">Waiting for your answer ({mine.length})</div>}
      {mine.map((r) => (
        <div key={r.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
          <div className="min-w-0 flex-1 basis-64 text-sm">
            {r.kind === "payment"
              ? <div>{name(r)} says they paid <span className="font-semibold tabular-nums">{m(r.amount)}</span> on {fmtDate(r.date)}</div>
              : <div>{name(r)} says this is not right: {r.title}, <span className="tabular-nums">{m(r.amount)}</span>, {fmtDate(r.date)}</div>}
            {r.note && <div className="text-muted-foreground break-words">“{r.note}”</div>}
            {r.photo_url && <a className="text-primary underline underline-offset-2" href={r.photo_url} target="_blank" rel="noopener noreferrer">See their photo</a>}
            {r.similar && (
              <div className="mt-1 flex items-start gap-1.5 text-xs text-warning">
                <AlertTriangle className="size-3.5 shrink-0 mt-px" />
                You already have {m(r.similar.amount)} from them on {fmtDate(r.similar.date)}. If it is the same money, reject this one.
              </div>
            )}
          </div>
          {canAnswer && (
            <div className="flex gap-2">
              {r.kind === "payment"
                ? <Button size="sm" onClick={() => setAsked({ r, accept: true })}><Check className="size-4 mr-1" /> Accept</Button>
                : onOpen && <Button size="sm" onClick={() => onOpen(r)}>Open ledger</Button>}
              <Button size="sm" variant="outline" onClick={() => setAsked({ r, accept: false })}>
                {r.kind === "payment" ? <><X className="size-4 mr-1" /> Reject</> : "It is right"}
              </Button>
            </div>
          )}
        </div>
      ))}
      {theirs.length > 0 && <div className="px-4 py-2 text-sm font-semibold">Waiting for them to accept ({theirs.length})</div>}
      {theirs.map((r) => (
        <div key={r.id} className="px-4 py-3 text-sm">
          {name(r)} · {r.title}
          <LineChanges changes={[r]} currency={currency} onCancel={canAnswer ? async (x) => {
            const a = await khataApi.cancel(x.id).catch(() => ({ ok: false, error: "Couldn't reach the server." }));
            if (!a.ok) toast.error(a.error ?? "Couldn't take it back");
            changed();
          } : undefined} />
        </div>
      ))}
      {asked && <AnswerDialog key={asked.r.id + asked.accept} {...asked} currency={currency} craft={craft} onClose={() => setAsked(null)} onDone={() => { setAsked(null); changed(); }} />}
    </Card>
  );
}

/** They said yes in the app to the ledger this store shared. Their number matches, and nothing else proves it is them. */
function AskingRow({ a, canAnswer, onDone }: { a: PersonAsking; canAnswer: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const say = async (yes: boolean) => {
    setBusy(true);
    const r = await khataApi.answerAsking(a.id, yes).catch(() => ({ ok: false, error: "Couldn't reach the server. Try again." }));
    setBusy(false);
    if (r.ok) toast.success(yes ? `${a.person} can see their ledger in the app now` : "They can't see this ledger");
    else toast.error(r.error ?? "Couldn't save your answer");
    onDone();
  };
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
      <div className="min-w-0 flex-1 basis-64 text-sm">
        <div className="font-semibold">Is this {a.person}?</div>
        <div className="break-words">{a.who}</div>
        <div className="text-muted-foreground">They want to see their ledger with you in the app. They see nothing until you say yes.</div>
      </div>
      {canAnswer && (
        <div className="flex gap-2">
          <Button size="sm" disabled={busy} onClick={() => void say(true)}><Check className="size-4 mr-1" /> Yes, it is them</Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void say(false)}>No</Button>
        </div>
      )}
    </div>
  );
}

function AnswerDialog({ r, accept, currency, craft, onClose, onDone }: { r: KhataRequestDto; accept: boolean; currency: string; craft: boolean; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [account, setAccount] = useState<string | null>(null);
  const [method, setMethod] = useState("cash");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const a = await khataApi.answer({ id: r.id, accept, reason, account_id: craft ? null : account, method }).catch(() => ({ ok: false, error: "Couldn't reach the server. Try again." }));
    setBusy(false);
    if (!a.ok) return void toast.error(a.error ?? "Couldn't save your answer");
    toast.success(accept ? "Payment accepted and taken off their balance" : "Your answer was sent");
    onDone();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{accept ? `Accept ${formatMoney(r.amount, currency)} from ${r.person}?` : r.kind === "payment" ? "Reject this payment?" : "Tell them it is right"}</DialogTitle></DialogHeader>
        {accept ? (
          craft
            ? <div className="space-y-1.5"><Label htmlFor="khata-method">How it was paid</Label><Input id="khata-method" value={method} onChange={(e) => setMethod(e.target.value)} /></div>
            : <AccountPicker label="Received into" value={account} onChange={setAccount} />
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="khata-reason">Why? {r.person} will read this.</Label>
            <Textarea id="khata-reason" rows={2} autoFocus maxLength={MAX_REASON} value={reason} onChange={(e) => setReason(e.target.value)}
              placeholder={r.kind === "payment" ? "The money didn't reach us" : "This is for the goods you took on Monday"} />
            {r.kind === "payment" && <p className="text-xs text-muted-foreground">What they owe stays as it is.</p>}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant={accept || r.kind !== "payment" ? "default" : "destructive"} disabled={busy || (!accept && !reason.trim())} onClick={() => void save()}>
            {busy ? "Saving…" : accept ? "Accept payment" : r.kind === "payment" ? "Reject payment" : "Send answer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface EntryToCorrect {
  /** The statement line (lib/person-ledger). */
  key: string;
  title: string;
  date: string;
  amount: number;
  /** A bigger amount here is better for the store, so it waits for them. */
  moreHelpsStore: boolean;
  /** A payment's money account; left out when the line has none to choose. */
  account_id?: string | null;
}

export function CorrectEntryDialog({ entry, person, live, currency, onClose, onDone }: {
  entry: EntryToCorrect | null; person: string;
  /** They can answer now. Otherwise a change counts at once. */
  live: boolean;
  currency: string; onClose: () => void; onDone: () => void;
}) {
  return entry ? <CorrectForm key={entry.key} entry={entry} person={person} live={live} currency={currency} onClose={onClose} onDone={onDone} /> : null;
}
function CorrectForm({ entry, person, live, currency, onClose, onDone }: { entry: EntryToCorrect; person: string; live: boolean; currency: string; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState(String(entry.amount));
  const [reason, setReason] = useState("");
  const [account, setAccount] = useState<string | null>(entry.account_id ?? null);
  const [busy, setBusy] = useState(false);
  const next = Number(amount), good = amount.trim() !== "" && Number.isFinite(next) && next >= 0;
  const moved = entry.account_id !== undefined && account !== (entry.account_id ?? null);
  const differs = good && Math.abs(next - entry.amount) > 0.004;
  const waits = live && differs && next > entry.amount === entry.moreHelpsStore;
  const save = async () => {
    setBusy(true);
    const a = await khataApi.correct({ key: entry.key, amount: next, reason, ...(moved ? { account_id: account } : {}) }).catch(() => ({ ok: false, error: "Couldn't reach the server. Try again.", waiting: false }));
    setBusy(false);
    if (!a.ok && !a.waiting) return void toast.error(a.error ?? "Couldn't correct it");
    toast.success(a.waiting ? `Sent to ${person}. Nothing changes until they accept it.` : "Corrected");
    onDone();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Correct this entry</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">
          {entry.title}, {fmtDate(entry.date)}: {formatMoney(entry.amount, currency)}. {person} sees this ledger, so the old amount stays readable beside the new one.
        </p>
        <div className="space-y-1.5">
          <Label htmlFor="khata-amount">Right amount</Label>
          <Input id="khata-amount" type="number" min="0" step="0.01" inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} onFocus={(e) => e.target.select()} />
          <p className="text-xs text-muted-foreground">Enter 0 if it should not be there at all.</p>
        </div>
        {entry.account_id !== undefined && next > 0 && <AccountPicker label="Money account" value={account} onChange={setAccount} autoDefault={false} />}
        <div className="space-y-1.5">
          <Label htmlFor="khata-why">Why? {person} will read this.</Label>
          <Textarea id="khata-why" rows={2} maxLength={MAX_REASON} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Typed 5,000 instead of 500" />
        </div>
        {differs && (
          <p role="status" className={"text-sm " + (waits ? "text-warning" : "text-success")}>
            {waits ? `This is in your favour, so it waits until ${person} accepts it.` : "This counts at once."}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={busy || !reason.trim() || !(differs || (good && moved))} onClick={() => void save()}>{busy ? "Saving…" : waits ? "Send to them" : "Correct"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A change that now waits for the other side. Says so, and is true: the form can close. */
export function sentToThem(r: { ok: boolean; error?: string; waiting?: boolean }): boolean {
  if (!r.ok && r.waiting) toast.success(r.error ?? "Sent to them. Nothing changes until they accept it.");
  return !r.ok && !!r.waiting;
}

/** One person's khata on a screen that lists its lines: is it shared, and what was asked or changed on it. */
export function useSharedKhata(debts: { party_id?: string | null }[], locks: KhataLock[], again: unknown) {
  const partyId = debts.find((d) => d.party_id)?.party_id ?? null;
  const lock = partyId ? locks.find((l) => l.party_id === partyId) ?? null : null;
  const [got, setGot] = useState<{ for: string; rows: KhataRequestDto[] } | null>(null);
  const shared = lock?.party_id ?? null;
  useEffect(() => {
    let live = true;
    if (shared) khataApi.list(shared).then((rows) => { if (live) setGot({ for: shared, rows }); }, () => {});
    return () => { live = false; };
  }, [shared, again]);
  return { lock, requests: got && got.for === shared ? got.rows : NONE };
}
const NONE: KhataRequestDto[] = [];

/** A statement line as the Correct form takes it. */
export const toCorrect = (l: { key: string; title: string; date: string; charge: number; paid: number }, side: "receivable" | "payable"): EntryToCorrect => ({
  key: l.key, title: l.title, date: l.date, amount: l.charge || l.paid, moreHelpsStore: (side === "receivable") === l.charge > 0,
});

/**
 * Asked before a bill, purchase or craft record on a shared khata is changed or
 * cancelled. Answers with the reason, or null when they changed their mind.
 */
export function useKhataReason(locks: KhataLock[]) {
  const [ask, setAsk] = useState<{ what: "change" | "cancel"; person: string } | null>(null);
  const [reason, setReason] = useState("");
  const answer = useRef<((r: string | null) => void) | null>(null);
  const close = (r: string | null) => { answer.current?.(r); answer.current = null; setAsk(null); };
  const shared = (partyId: string | null | undefined, createdAt?: string | null) => entryLocked(locks, partyId, createdAt);
  /** "" when the khata isn't shared: nobody reads a reason. */
  const askReason = (what: "change" | "cancel", e: { party_id: string | null | undefined; created_at?: string | null; person: string }) =>
    !shared(e.party_id, e.created_at) ? Promise.resolve("") : new Promise<string | null>((resolve) => {
      answer.current = resolve;
      setReason("");
      setAsk({ what, person: e.person });
    });
  const reasonDialog = (
    <Dialog open={!!ask} onOpenChange={(o) => !o && close(null)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><History className="size-4" /> {ask?.what === "cancel" ? "Cancel this on a shared ledger?" : "Change this on a shared ledger?"}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">
          {ask?.person} sees this in their app. What it said before stays readable there. A change in your favour waits until they accept it; any other counts at once.
        </p>
        <div className="space-y-1.5">
          <Label htmlFor="khata-reason-ask">Why? They will read this.</Label>
          <Textarea id="khata-reason-ask" rows={2} autoFocus maxLength={MAX_REASON} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => close(null)}>Go back</Button>
          <Button variant={ask?.what === "cancel" ? "destructive" : "default"} disabled={!reason.trim()} onClick={() => close(reason.trim())}>{ask?.what === "cancel" ? "Cancel it" : "Save change"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
  return { shared, askReason, reasonDialog };
}

const EVERY: Record<RemindEvery | "off", string> = { off: "Off", once: "Once", day: "Every day", week: "Every week", month: "Every month" };
const localDay = (ahead = 0) => { const d = new Date(); d.setDate(d.getDate() + ahead); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/**
 * Reminding someone, in their phone app, of what they owe: by hand, or by itself.
 * Draws nothing when they owe nothing and no reminder is set. The server works
 * out the amount and allows one a day.
 */
export function KhataReminder({ partyId, person, currency, canSend, again = 0 }: { partyId: string; person: string; currency: string; canSend: boolean; again?: unknown }) {
  const [got, setGot] = useState<{ for: string; state: ReminderState | null } | null>(null);
  const [turn, setTurn] = useState(0);
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<{ every: RemindEvery | "off"; from: string } | null>(null);
  useEffect(() => {
    let live = true;
    khataApi.reminder(partyId).then((state) => { if (live) setGot({ for: partyId, state }); }, () => {});
    return () => { live = false; };
  }, [partyId, again, turn]);
  const st = got?.for === partyId ? got.state : null;
  const owed = !!st && st.owed >= 0.005;
  if (!st || (!owed && !st.every)) return null;
  const run = async (what: Promise<{ ok: boolean; error?: string }>, done: string) => {
    setBusy(true);
    const a = await what.catch(() => ({ ok: false, error: "Couldn't reach the server. Try again." }));
    setBusy(false);
    setTurn((n) => n + 1);
    if (!a.ok) { toast.error(a.error ?? "Couldn't save it"); return false; }
    toast.success(done);
    return true;
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm">
      <div className="flex min-w-0 items-center gap-2">
        <BellRing className="size-4 shrink-0 text-muted-foreground" />
        <span>
          {owed ? <>Remind them in the app of the <span className="font-semibold tabular-nums">{formatMoney(st.owed, currency)}</span> they owe.</> : "They owe nothing now, so no reminder goes out."}
          {st.every && st.next_on ? <span className="text-muted-foreground"> {EVERY[st.every]}, next on {fmtDate(st.next_on)}.</span> : null}
        </span>
      </div>
      {canSend && (
        <div className="flex gap-2">
          {owed && <Button size="sm" variant="outline" disabled={busy || st.sent_today} onClick={() => void run(khataApi.remind(partyId), `${person} was reminded`)}>{st.sent_today ? "Reminded today" : "Remind"}</Button>}
          <Button size="sm" variant="ghost" onClick={() => setPlan({ every: st.every ?? "week", from: st.next_on ?? localDay(1) })}>{st.every ? "Change" : "Automatic"}</Button>
        </div>
      )}
      <Dialog open={!!plan} onOpenChange={(o) => !o && setPlan(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Automatic reminder</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">{person} gets it in their phone app on these days, only while they owe you something.</p>
          {plan && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="khata-every">How often</Label>
                <Select value={plan.every} onValueChange={(v) => setPlan({ ...plan, every: v as RemindEvery | "off" })}>
                  <SelectTrigger id="khata-every"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(EVERY).map(([k, label]) => <SelectItem key={k} value={k}>{label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {plan.every !== "off" && (
                <div className="space-y-1.5">
                  <Label htmlFor="khata-from">{plan.every === "once" ? "On" : "Starting"}</Label>
                  <DateInput id="khata-from" value={plan.from} onChange={(e) => setPlan({ ...plan, from: e.target.value })} />
                </div>
              )}
            </div>
          )}
          {plan && plan.every !== "off" && plan.from === localDay() && <p className="text-sm text-muted-foreground">{st.sent_today ? "Today's was already sent, so the next one goes after it." : "The first one goes out as soon as you save."}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPlan(null)}>Cancel</Button>
            <Button disabled={busy || !plan || (plan.every !== "off" && !plan.from)} onClick={async () => {
              const off = plan!.every === "off";
              if (await run(khataApi.planReminder(partyId, off ? null : plan!.every as RemindEvery, plan!.from), off ? "Automatic reminder turned off" : "Automatic reminder set")) setPlan(null);
            }}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** The same, opened from a list. */
export function ReminderDialog({ partyId, person, currency, onClose }: { partyId: string; person: string; currency: string; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader><DialogTitle>Remind {person}</DialogTitle></DialogHeader>
        <KhataReminder partyId={partyId} person={person} currency={currency} canSend />
      </DialogContent>
    </Dialog>
  );
}
