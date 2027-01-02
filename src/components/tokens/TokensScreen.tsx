"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BadgeAlert, Ban, Banknote, FlaskConical, KeyRound, LogIn, Monitor, Plus, Printer, Search, Ticket, UserRoundCheck } from "lucide-react";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { AccountPicker } from "@/components/AccountPicker";
import { useConfirm } from "@/components/ConfirmDialog";
import { PatientLoginDialog } from "@/components/tokens/PatientLoginDialog";
import { GiveTokenDialog, type GiveFor } from "@/components/tokens/GiveTokenDialog";
import { WaitingBoard } from "@/components/tokens/WaitingBoard";
import { RowActions } from "@/components/RowActions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useAddNew } from "@/hooks/useAddNew";
import { tokensOn } from "@/lib/clinic-settings";
import { fmtDate } from "@/lib/date-format";
import { formatMoney } from "@/lib/format";
import type { ScreenNav } from "@/lib/screen-nav";
import {
  buildTokenSlipHtml, rowsInTurn, TOKEN_STATE_LABEL, type TokenDeskDto, type TokenRowDto, type TokensApi, type TokenState,
} from "@/lib/tokens";
import { waitedWords } from "@/lib/visits";
import { searchText } from "@/lib/phone";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const EVERY = 20_000;

/** The groups, in the order the desk works through them. */
const GROUPS: { title: string; states: TokenState[]; empty?: string }[] = [
  { title: "Waiting", states: ["waiting", "ready"], empty: "Nobody is waiting." },
  { title: "With the doctor", states: ["in"] },
  { title: "Out for tests", states: ["tests"] },
  { title: "Booked online, not here yet", states: ["booked"] },
  { title: "Done today", states: ["seen", "cancelled"] },
];

/**
 * The desk: give a token, take the fee, and see where everyone is. `?screen=1`
 * is the board for a television in the waiting room; `?patient=` opens straight
 * on a token for someone picked on the Patients page.
 *
 * ⚠️ COPIED verbatim to the desktop.
 */
export function TokensScreen({ api, nav }: { api: TokensApi; nav: ScreenNav }) {
  const { currentShop, hasPerm } = useShop();
  const { confirm, dialog } = useConfirm();
  const params = useMemo(() => new URLSearchParams(nav.query), [nav.query]);
  const [desk, setDesk] = useState<TokenDeskDto | null>(null);
  const [now, setNow] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [doctor, setDoctor] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [giving, setGiving] = useState<GiveFor | null>(null);
  const [paying, setPaying] = useState<TokenRowDto | null>(null);
  const [account, setAccount] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loginFor, setLoginFor] = useState<string | null>(null);

  const on = tokensOn(currentShop);
  const currency = currentShop?.currency ?? "PKR";
  const mayGive = hasPerm("patients", "create") || hasPerm("patients", "edit");
  const mayCharge = hasPerm("pos", "create");
  const board = params.get("screen") === "1";
  const shopId = currentShop?.id;

  const load = useCallback(async () => {
    try {
      setDesk(await api.desk());
      setNow(Date.now());
      setProblem(null);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Could not load the tokens.");
    }
  }, [api]);
  useEffect(() => {
    if (!shopId || !on) return;
    const look = () => { if (document.visibilityState === "visible") void load(); };
    const first = setTimeout(look, 0);
    const t = setInterval(look, board ? 8_000 : EVERY);
    window.addEventListener("focus", look);
    return () => { clearTimeout(first); clearInterval(t); window.removeEventListener("focus", look); };
  }, [load, shopId, on, board]);

  const wanted = params.get("patient");
  useEffect(() => {
    if (!wanted || !desk) return;
    setGiving({ patient_id: wanted, doctor_id: params.get("doctor") });
    nav.setQuery("");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per address
  }, [wanted, !!desk]);

  useAddNew({ token: on && mayGive && (() => setGiving({})) });

  if (!on) return <div className="p-12 text-center text-muted-foreground">Tokens are off. The owner can turn them on in Settings → Hospital.</div>;
  if (board) return <WaitingBoard desk={desk} name={currentShop?.name ?? ""} onClose={() => nav.setQuery("")} />;

  const run = async (what: () => Promise<{ ok: boolean }>, done: string): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      const r = await what();
      if (!r.ok) { toast.error(failure(r)); return false; }
      toast.success(done);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Something went wrong.");
      return false;
    } finally {
      setBusy(false);
      void load();
    }
  };

  const print = async (t: TokenRowDto) => {
    if (!currentShop || !desk) return;
    await api.printSlip(buildTokenSlipHtml({
      number: t.number, day: desk.day, patient_name: t.patient_name, patient_mr_no: t.patient_mr_no, doctor_name: t.doctor_name,
      room: desk.doctors.find((d) => d.id === t.doctor_id)?.room ?? null, order_number: t.order_number, given_at: t.arrived_at,
      fee: t.fee_state === "paid" ? `${formatMoney(t.fee, currency)} paid` : t.fee_state === "due" ? `${formatMoney(t.fee, currency)} to pay` : t.free_reason ? "Free" : null,
    }, { name: currentShop.name, phone: currentShop.phone }));
  };

  const cancel = async (t: TokenRowDto) => {
    if (!(await confirm({
      title: `Cancel token ${t.number}?`,
      description: t.fee_state === "paid"
        ? `${t.patient_name} has paid the fee. It stays on bill ${t.order_number}; refund it from Sales if you give it back.`
        : `${t.patient_name} leaves the queue. The number is not given to anyone else today.`,
      confirmLabel: "Cancel token", variant: "destructive",
    }))) return;
    void run(() => api.cancel(t.id), `Token ${t.number} cancelled`);
  };
  const waive = async (t: TokenRowDto) => {
    if (!(await confirm({
      title: "Let them in without the fee?", description: `${t.patient_name} won't be charged ${formatMoney(t.fee, currency)}. It is written in the activity log.`, confirmLabel: "No fee",
    }))) return;
    void run(() => api.waiveFee(t.id), "No fee for this visit");
  };

  const typed = searchText(q);
  const shown = rowsInTurn(desk?.rows ?? []).filter((r) =>
    (!doctor || r.doctor_id === doctor || (doctor === "any" && !r.doctor_id))
    && (!typed || String(r.number) === typed.replace("#", "") || r.patient_name.toLowerCase().includes(typed)
      || (r.patient_phone ?? "").includes(typed) || (r.patient_mr_no ?? "").toLowerCase().includes(typed) || r.order_number === typed));
  const inQueue = (id: string | null) => (desk?.rows ?? []).filter((r) => r.doctor_id === id && (r.state === "waiting" || r.state === "ready")).length;
  const expected = (desk?.expected ?? []).filter((e) => !doctor || e.doctor_id === doctor);

  const under = (t: TokenRowDto): string => {
    const wait = t.arrived_at ? waitedWords(t.arrived_at, now) : "";
    switch (t.state) {
      case "waiting": return t.skipped ? "Called, not found" : wait === "just now" ? "Just arrived" : `Waiting ${wait}`;
      case "tests": return t.tests.total ? `${t.tests.done} of ${t.tests.total} result${t.tests.total === 1 ? "" : "s"} in${t.tests.unbilled ? `, ${t.tests.unbilled} not billed yet` : ""}`
        : t.tests.unbilled ? "Tests not billed yet" : "Tests done outside";
      default: return TOKEN_STATE_LABEL[t.state];
    }
  };

  const row = (t: TokenRowDto) => (
    <li key={t.id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 ${t.state === "cancelled" ? "opacity-60" : ""}`}>
      <span className="w-12 shrink-0 text-2xl font-bold leading-none tabular-nums">{t.number}</span>
      <span className="min-w-0 flex-1 basis-48">
        <span className="flex flex-wrap items-center gap-x-2 font-medium">
          <span className="truncate">{t.patient_name}</span>
          <span className="text-xs font-normal text-muted-foreground">{[t.patient_mr_no, [t.patient_age, t.patient_gender].filter(Boolean).join(" / ")].filter(Boolean).join(" · ")}</span>
          {t.urgent && <Badge variant="destructive">Urgent</Badge>}
          {t.state === "ready" && <Badge>Results ready</Badge>}
        </span>
        <span className="block truncate text-sm text-muted-foreground">
          {[t.doctor_name ?? "Any doctor", under(t), t.order_number && `Order ${t.order_number}`].filter(Boolean).join(" · ")}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        {t.state === "booked" && mayGive && (
          <Button size="sm" onClick={() => setGiving({ patient_id: t.patient_id, patient_name: t.patient_name, doctor_id: t.doctor_id, token_id: t.id, number: t.number })}>
            <LogIn className="me-2 size-4" /> Arrived
          </Button>
        )}
        {t.state !== "booked" && t.state !== "cancelled" && t.fee_state === "due" && (mayCharge
          ? <Button size="sm" variant="outline" onClick={() => setPaying(t)}><Banknote className="me-2 size-4" /> Take {formatMoney(t.fee, currency)}</Button>
          : <Badge variant="secondary">Fee due</Badge>)}
        {t.fee_state === "paid" && t.state !== "cancelled" && <span className="text-xs text-muted-foreground">Fee paid</span>}
        {mayGive && ((t.state === "waiting" && t.skipped) || t.state === "tests") && (
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void run(() => api.back(t.id), `${t.patient_name} is back in the queue`)}>
            <UserRoundCheck className="me-2 size-4" /> {t.state === "tests" ? "Back with reports" : "Here now"}
          </Button>
        )}
        <RowActions
          actions={[
            { label: "Print token", icon: Printer, onClick: () => void print(t), hidden: t.state === "cancelled" || t.state === "booked" },
            { label: t.urgent ? "Not urgent" : "Urgent, goes first", icon: BadgeAlert, onClick: () => void run(() => api.setUrgent(t.id, !t.urgent), t.urgent ? "Back in turn" : `Token ${t.number} goes first`), hidden: !mayGive || !["waiting", "ready"].includes(t.state) },
            { label: "Let in without the fee", icon: Banknote, onClick: () => void waive(t), hidden: !mayGive || t.fee_state !== "due" || ["cancelled", "booked"].includes(t.state) },
            { label: "Open consultation", icon: FlaskConical, onClick: () => api.openVisit?.(t.visit_id!), hidden: !t.visit_id || !api.openVisit || !hasPerm("consultations", "view") },
            { label: "Patient page login", icon: KeyRound, onClick: () => setLoginFor(t.patient_id), hidden: !api.patientLogin || !mayGive },
            { label: "Cancel token", icon: Ban, onClick: () => void cancel(t), destructive: true, hidden: !mayGive || !["waiting", "booked"].includes(t.state) },
          ]}
        />
      </span>
    </li>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-3xl font-bold"><Ticket className="size-7 text-primary" /> Tokens</h1>
          <p className="mt-1 text-muted-foreground">{desk ? fmtDate(desk.day) : "Today"}. Give a token, take the fee, and the doctor calls them in turn.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => nav.setQuery("screen=1")} title="A board for a television in the waiting room"><Monitor className="me-2 size-4" /> Waiting room screen</Button>
          {mayGive && <Button onClick={() => setGiving({})} disabled={!desk} className="bg-gradient-primary text-primary-foreground hover:opacity-90"><Plus className="me-2 size-4" /> Give token</Button>}
        </div>
      </header>

      <div className="space-y-3">
        <div className="relative">
          <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="ps-9" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search today's tokens" placeholder="Token, patient name, phone or MR number" />
        </div>
        {!!desk?.doctors.length && (
          <div className="flex flex-wrap gap-1.5">
            <Pick on={!doctor} onClick={() => setDoctor(null)}>Everyone</Pick>
            {desk.doctors.map((d) => (
              <Pick key={d.id} on={doctor === d.id} onClick={() => setDoctor(d.id)}>
                {d.name}{inQueue(d.id) > 0 && <b className="ms-2 tabular-nums">{inQueue(d.id)}</b>}
              </Pick>
            ))}
            {desk.rows.some((r) => !r.doctor_id) && <Pick on={doctor === "any"} onClick={() => setDoctor("any")}>Any doctor</Pick>}
          </div>
        )}
      </div>

      {problem && (
        <Card className="space-y-3 p-8 text-center"><p className="text-muted-foreground">{problem}</p><Button variant="outline" onClick={() => void load()}>Try again</Button></Card>
      )}
      {!desk && !problem && <div className="p-12 text-center text-muted-foreground">Loading…</div>}
      {desk && GROUPS.map((g) => {
        const rows = shown.filter((r) => g.states.includes(r.state));
        if (!rows.length && !g.empty) return null;
        return (
          <Card key={g.title} className="overflow-hidden shadow-card">
            <h2 className="border-b px-4 py-2.5 font-semibold">{g.title}{rows.length > 0 && <span className="ms-2 font-normal text-muted-foreground">{rows.length}</span>}</h2>
            {rows.length ? <ul className="divide-y">{rows.map(row)}</ul>
              : <p className="px-4 py-6 text-center text-sm text-muted-foreground">{typed ? "No token matches that." : g.empty}</p>}
          </Card>
        );
      })}
      {expected.length > 0 && !typed && (
        <Card className="overflow-hidden shadow-card">
          <h2 className="border-b px-4 py-2.5 font-semibold">Told to come back today<span className="ms-2 font-normal text-muted-foreground">{expected.length}</span></h2>
          <ul className="divide-y">
            {expected.map((e) => (
              <li key={e.patient_id} className="flex items-center gap-4 px-4 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{e.patient_name}</span>
                  <span className="block truncate text-sm text-muted-foreground">{[e.doctor_name, e.patient_phone].filter(Boolean).join(" · ")}</span>
                </span>
                {mayGive && <Button size="sm" variant="outline" onClick={() => setGiving({ patient_id: e.patient_id, patient_name: e.patient_name, doctor_id: e.doctor_id })}>Give token</Button>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {giving && desk && (
        <GiveTokenDialog api={api} desk={desk} start={giving} currency={currency} mayCharge={mayCharge}
          onClose={() => setGiving(null)} onGiven={(t) => { void load(); void print(t); }}
          onLogin={api.patientLogin ? (id) => setLoginFor(id) : undefined} />
      )}
      {loginFor && api.patientLogin && (
        <PatientLoginDialog patientId={loginFor} create={api.patientLogin} printSlip={api.printSlip} onClose={() => setLoginFor(null)} />
      )}
      <Dialog open={!!paying} onOpenChange={(o) => !o && setPaying(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Take {formatMoney(paying?.fee ?? 0, currency)} from {paying?.patient_name}</DialogTitle>
            <DialogDescription>Consultation fee, token {paying?.number}.</DialogDescription>
          </DialogHeader>
          <AccountPicker value={account} onChange={setAccount} label="Received into" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPaying(null)}>Cancel</Button>
            <Button disabled={busy} onClick={async () => { const t = paying!; if (await run(() => api.takeFee(t.id, account), "Fee taken")) setPaying(null); }}>{busy ? "Saving…" : "Take fee"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {dialog}
    </div>
  );
}

function Pick({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <Button type="button" size="sm" className="h-8" aria-pressed={on} variant={on ? "default" : "outline"} onClick={onClick}>{children}</Button>;
}
