"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AccountPicker } from "@/components/AccountPicker";
import { PatientPicker, type PatientLite } from "@/components/PatientPicker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fmtDate } from "@/lib/date-format";
import { formatMoney } from "@/lib/format";
import { capitalName, capitalNamesOn } from "@/lib/capital-names";
import { useShop } from "@/contexts/ShopContext";
import { Input } from "@/components/ui/input";
import { GENDERS, newPatientFrom } from "@/lib/tokens";
import type { DeskPatient, FeeChoice, TokenDeskDto, TokenQuote, TokenRowDto, TokensApi } from "@/lib/tokens";
import { PhoneInput } from "@/components/PhoneInput";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";

/** Who the dialog opens on; empty = pick someone. */
export interface GiveFor {
  patient_id?: string;
  patient_name?: string;
  doctor_id?: string | null;
  /** An online token whose patient has arrived: it keeps its number. */
  token_id?: string;
  number?: number;
}

const REMEMBER = "ucu.tokenDoctor";
const lastPick = () => { try { return localStorage.getItem(REMEMBER); } catch { return null; } };

const BLANK = { name: "", phone: "", age: "", gender: "" };

/** ⚠️ COPIED verbatim to the desktop. */
export function GiveTokenDialog({ api, desk, start, currency, mayCharge, onClose, onGiven, onLogin }: {
  api: TokensApi;
  desk: TokenDeskDto;
  start: GiveFor;
  currency: string;
  mayCharge: boolean;
  onClose: () => void;
  /** Given: reload the desk and print the slip. */
  onGiven: (t: TokenRowDto) => void;
  onLogin?: (patientId: string) => void;
}) {
  // Someone opened from a list is known by id; the picker's own list fills in the rest.
  const [patient, setPatient] = useState<PatientLite | null>(
    start.patient_id ? { id: start.patient_id, name: start.patient_name ?? "This patient", phone: null, age: null, gender: null } : null);
  const [doctorId, setDoctorId] = useState<string | null>(() => {
    if (start.doctor_id !== undefined && (start.doctor_id === null || desk.doctors.some((d) => d.id === start.doctor_id))) return start.doctor_id;
    if (desk.doctors.length === 1) return desk.doctors[0]!.id;
    const last = lastPick();
    return desk.doctors.some((d) => d.id === last && d.here) ? last : null;
  });
  // With several doctors nobody is assumed: the wrong queue is the easy mistake here.
  const [chosen, setChosen] = useState(doctorId !== null || start.doctor_id === null || desk.doctors.length === 0);
  const [quote, setQuote] = useState<TokenQuote | null>(null);
  const [fee, setFee] = useState<FeeChoice>(mayCharge ? "paid" : "later");
  const [account, setAccount] = useState<string | null>(null);
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [given, setGiven] = useState<TokenRowDto | null>(null);
  const run = useRef(0);
  const { currentShop } = useShop();
  const caps = capitalNamesOn(currentShop);
  // Someone who isn't on the register yet is added right here, with the token.
  const [isNew, setIsNew] = useState(false);
  const [form, setForm] = useState(BLANK);
  const [similar, setSimilar] = useState<DeskPatient[]>([]);
  const asked = useRef(0);
  useEffect(() => {
    const mine = ++asked.current;
    const t = setTimeout(() => {
      const look = isNew && (form.name.trim().length > 2 || form.phone.trim().length > 6)
        ? api.similar(form.name, form.phone) : Promise.resolve([]);
      // Only a hint: a desk that can't ask still registers people.
      look.then((l) => { if (mine === asked.current) setSimilar(l); }).catch(() => { if (mine === asked.current) setSimilar([]); });
    }, 350);
    return () => clearTimeout(t);
  }, [api, isNew, form.name, form.phone]);
  const startNew = (typed: string) => {
    const f = newPatientFrom(typed);
    setForm({ ...BLANK, ...f, name: capitalName(f.name, caps) });
    setPatient(null);
    setQuote(null);
    setIsNew(true);
  };
  const choose = (p: PatientLite | null) => { setIsNew(false); setQuote(null); setPatient(p); };

  useEffect(() => {
    if (!patient || !chosen) return;
    const mine = ++run.current;
    api.quote(patient.id, doctorId)
      .then((q) => { if (mine === run.current) setQuote(q); })
      .catch(() => { if (mine === run.current) setQuote(null); });
  }, [api, patient, doctorId, chosen]);

  // Someone new has no earlier visit to come back on, so the doctor's own fee is theirs.
  const newFee = doctorId ? desk.doctors.find((d) => d.id === doctorId)?.fee ?? desk.fee : desk.fee;
  const cost = isNew ? (chosen ? newFee : 0) : quote?.fee ?? 0;
  const known = isNew ? !!form.name.trim() : !!patient && !!quote;
  const ready = known && chosen;

  const give = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      let who = patient;
      if (isNew) {
        const r = await api.register({ name: form.name.trim(), phone: form.phone.trim() || null, age: form.age.trim() || null, gender: form.gender || null });
        if (!r.ok) return void toast.error(failure(r), { duration: 8000 });
        // On the register from here: if the token fails, trying again must not register them twice.
        who = (r as { patient: DeskPatient }).patient;
        choose(who);
      }
      if (!who) return;
      const res = await api.give({
        patient_id: who.id, doctor_id: doctorId, urgent, fee: cost > 0 ? fee : "later",
        account_id: account, token_id: start.token_id ?? null,
      });
      if (!res.ok) return void toast.error(failure(res), { duration: 8000 });
      try { if (doctorId) localStorage.setItem(REMEMBER, doctorId); } catch { /* private window */ }
      if (res.fee_error) toast.error(`Token ${res.token.number} is given, but the fee was not taken: ${res.fee_error}`, { duration: 10_000 });
      if (res.existing) toast.info(`${res.token.patient_name} already has token ${res.token.number}`);
      setGiven(res.token);
      onGiven(res.token);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not give a token.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-add-new="token" className="sm:max-w-md">
        {given ? (
          <>
            <DialogHeader>
              <DialogTitle>Token {given.number} for {given.patient_name}</DialogTitle>
              <DialogDescription>{[given.doctor_name ?? "Any doctor", given.order_number && `Order ${given.order_number}`].filter(Boolean).join(" · ")}</DialogDescription>
            </DialogHeader>
            <p className="py-4 text-center text-7xl font-bold tabular-nums">{given.number}</p>
            <DialogFooter className="gap-2">
              {onLogin && <Button variant="outline" onClick={() => { onClose(); onLogin(given.patient_id); }}>Patient page login</Button>}
              <Button variant="outline" onClick={() => onGiven(given)}>Print again</Button>
              <Button autoFocus onClick={onClose}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{start.token_id ? `${start.patient_name} has arrived` : "Give a token"}</DialogTitle>
              <DialogDescription>{start.token_id ? `They keep token ${start.number}, taken online.` : "Find the patient, or add someone new here."}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              {!start.token_id && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Patient">
                    <Button type="button" size="sm" variant={isNew ? "outline" : "default"} aria-pressed={!isNew} onClick={() => { if (isNew) choose(null); }}>Registered</Button>
                    <Button type="button" size="sm" variant={isNew ? "default" : "outline"} aria-pressed={isNew} onClick={() => { if (!isNew) startNew(""); }}>New patient</Button>
                  </div>
                  {isNew ? (
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="np-name">Name</Label>
                        <Input id="np-name" autoFocus maxLength={120} value={form.name} className={caps ? "uppercase" : undefined} onChange={(e) => setForm({ ...form, name: capitalName(e.target.value, caps) })} />
                      </div>
                      <div className="grid grid-cols-[1fr_6rem] gap-3">
                        <div className="space-y-1.5">
                          <Label htmlFor="np-phone">Phone</Label>
                          <PhoneInput id="np-phone" maxLength={40} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="np-age">Age</Label>
                          <Input id="np-age" maxLength={20} placeholder="32" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} />
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Sex">
                        {GENDERS.map((g) => (
                          <Button key={g} type="button" size="sm" variant={form.gender === g ? "default" : "outline"} aria-pressed={form.gender === g} onClick={() => setForm({ ...form, gender: form.gender === g ? "" : g })}>{g}</Button>
                        ))}
                      </div>
                      {similar.length > 0 && (
                        <div className="space-y-2 rounded-lg border border-warning/50 p-3">
                          <p className="text-sm font-medium">Already registered?</p>
                          {similar.map((p) => (
                            <div key={p.id} className="flex items-center gap-3">
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm">{p.name}</span>
                                <span className="block truncate text-xs text-muted-foreground">{[p.mr_no, p.age, p.gender, p.phone].filter(Boolean).join(" · ")}</span>
                              </span>
                              <Button type="button" size="sm" variant="outline" onClick={() => choose(p)}>Use this one</Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : <PatientPicker value={patient} onChange={choose} onNew={startNew} />}
                </div>
              )}
              {desk.doctors.length > 0 && !start.token_id && (
                <div className="space-y-1.5">
                  <Label htmlFor="token-doctor">Doctor</Label>
                  <Select value={chosen ? doctorId ?? "any" : ""} onValueChange={(v) => { setDoctorId(v === "any" ? null : v); setChosen(true); setQuote(null); }}>
                    <SelectTrigger id="token-doctor"><SelectValue placeholder="Choose the doctor" /></SelectTrigger>
                    <SelectContent>
                      {desk.doctors.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {[d.name, d.fee > 0 && formatMoney(d.fee, currency), !d.here && "not in today"].filter(Boolean).join(" · ")}
                        </SelectItem>
                      ))}
                      <SelectItem value="any">Any doctor</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
              {chosen && (isNew || (patient && quote)) && (cost > 0 ? (
                <div className="space-y-3 rounded-lg border p-3">
                  <div className="flex items-baseline justify-between"><span className="text-sm text-muted-foreground">Consultation fee</span><span className="text-xl font-bold tabular-nums">{formatMoney(cost, currency)}</span></div>
                  <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Fee">
                    {([["paid", "Paid now"], ["later", "Pay later"], ["none", "No fee"]] as const).map(([k, label]) => (
                      <Button key={k} type="button" size="sm" variant={fee === k ? "default" : "outline"} aria-pressed={fee === k} disabled={k === "paid" && !mayCharge} onClick={() => setFee(k)}>{label}</Button>
                    ))}
                  </div>
                  {fee === "paid" && <AccountPicker value={account} onChange={setAccount} label="Received into" />}
                </div>
              ) : (
                <p className="rounded-lg border p-3 text-sm">{quote?.free_since && !isNew ? `Free return visit: they paid on ${fmtDate(quote.free_since)}.` : "No consultation fee is set, so nothing is charged."}</p>
              ))}
              <div className="flex items-center gap-2">
                <Checkbox id="token-urgent" checked={urgent} onCheckedChange={(v) => setUrgent(v === true)} />
                <Label htmlFor="token-urgent" className="font-normal">Urgent, goes in before the others</Label>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button disabled={!ready || busy} onClick={() => void give()}>
                {busy ? "Saving…" : cost > 0 && fee === "paid" ? `Take ${formatMoney(cost, currency)} and give token` : start.token_id ? "Mark arrived" : "Give token"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
