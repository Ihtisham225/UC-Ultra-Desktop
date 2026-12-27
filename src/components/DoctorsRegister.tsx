"use client";

import { useCallback, useEffect, useState } from "react";
import { Archive, ArchiveRestore, Copy, Edit2, KeyRound, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useShop } from "@/contexts/ShopContext";
import { useConfirm } from "@/components/ConfirmDialog";
import { RowActions } from "@/components/RowActions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { tokensOn, visitDaysText, WEEKDAYS } from "@/lib/clinic-settings";
import { formatMoney } from "@/lib/format";
import { servicesFor } from "@/lib/hospital-services";
import type { NewLogin, RegisterApi, RegisterEntryDto, RegisterEntryInput } from "@/lib/patients-register";

const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";
const NEW = "new", NONE = "none";

interface Form {
  id?: string;
  name: string;
  fee: string;
  room: string;
  days: number[];
  hours: string;
  /** "new", "none", or the user it is linked to. */
  login: string;
  username: string;
  password: string;
}

/**
 * The hospital's doctors: what a consultation costs, where and when they sit,
 * and the login they sign in with. Shown on Patients and on Staff, which are the
 * same list. ⚠️ COPIED verbatim to the desktop; each app passes its own `api`.
 */
export function DoctorsRegister({ api, canEdit, onChanged }: { api: RegisterApi; canEdit: boolean; onChanged?: () => void }) {
  const { currentShop, hasPerm } = useShop();
  const { confirm, dialog } = useConfirm();
  const [items, setItems] = useState<RegisterEntryDto[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [logins, setLogins] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<(NewLogin & { name: string }) | null>(null);
  const currency = currentShop?.currency ?? "PKR";
  const consults = !!servicesFor(currentShop)?.consultations;
  const tokens = tokensOn(currentShop);
  const mayAddLogin = hasPerm("staff", "create");

  const load = useCallback(async () => {
    try {
      setItems(await api.list());
    } catch (e) {
      setItems((was) => was ?? []);
      toast.error(e instanceof Error ? e.message : "Could not load the doctors.");
    }
    // The parent rebuilds the api each render; its calls never change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { void load(); }, [load]);

  const open = (d?: RegisterEntryDto, login?: string) => {
    setForm({
      id: d?.id, name: d?.name ?? "", fee: d?.fee ? String(d.fee) : "", room: d?.room ?? "", days: d?.visit_days ?? [], hours: d?.hours ?? "",
      login: login ?? d?.user_id ?? (d || !consults || !mayAddLogin ? NONE : NEW), username: "", password: "",
    });
    api.logins?.().then(setLogins).catch(() => setLogins([]));
  };
  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const changed = () => { void load(); onChanged?.(); };

  const save = async () => {
    if (!form || busy) return;
    const name = form.name.trim();
    if (!name) return void toast.error("Enter the doctor's name");
    setBusy(true);
    try {
      const input: RegisterEntryInput = {
        id: form.id, name, room: form.room.trim() || null, visit_days: form.days, hours: form.hours.trim() || null, fee: Number(form.fee) || 0,
        ...(form.login === NEW
          ? { new_login: { username: form.username.trim() || null, password: form.password || null } }
          : { user_id: form.login === NONE ? null : form.login }),
      };
      const res = await api.save(input);
      if (!res.ok) return void toast.error(failure(res), { duration: 8000 });
      const login = (res as { login?: NewLogin }).login;
      setForm(null);
      if (login) setMade({ ...login, name });
      else toast.success("Saved");
      changed();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the doctor.");
    } finally {
      setBusy(false);
    }
  };

  const archive = async (d: RegisterEntryDto) => {
    const res = await api.setArchived(d.id, !d.is_archived);
    if (!res.ok) return void toast.error(failure(res));
    if (!d.is_archived && d.user_name) toast.info(`${d.name} can still sign in. Block the login on the Staff page if they have left.`, { duration: 8000 });
    changed();
  };
  const remove = async (d: RegisterEntryDto) => {
    if (!(await confirm({
      title: `Delete ${d.name}?`,
      description: d.user_name ? "Their staff login stays. Remove it on the Staff page if they have left." : "They come off the list of doctors.",
      variant: "destructive",
    }))) return;
    const res = await api.remove(d.id);
    // The server refuses a doctor patients are filed under and says to archive them.
    if (!res.ok) return void toast.error(failure(res));
    toast.success("Deleted");
    changed();
  };

  const about = (d: RegisterEntryDto) => [
    consults && !!d.fee && formatMoney(d.fee, currency),
    d.room && (/room/i.test(d.room) ? d.room : `Room ${d.room}`),
    consults && !!d.visit_days?.length && visitDaysText(d.visit_days),
    d.hours,
    d.patient_count === 0 ? "No patients" : `${d.patient_count} patient${d.patient_count === 1 ? "" : "s"}`,
  ].filter(Boolean).join(" · ");
  const linkable = [...logins, ...(form && form.login !== NEW && form.login !== NONE && !logins.some((l) => l.id === form.login)
    ? [{ id: form.login, name: items?.find((d) => d.id === form.id)?.user_name ?? "Staff" }] : [])];

  return (
    <div className="space-y-4">
      {canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">Each doctor signs in with their own username and opens on their waiting patients.</p>
          <Button onClick={() => open()} className="bg-gradient-primary text-primary-foreground hover:opacity-90"><Plus className="me-2 size-4" /> Add doctor</Button>
        </div>
      )}
      <Card className="overflow-hidden shadow-card">
        {items === null ? <div className="p-10 text-center text-muted-foreground">Loading…</div>
        : items.length === 0 ? <div className="p-10 text-center text-sm text-muted-foreground">No doctors yet.</div> : (
          <ul className="divide-y">
            {items.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-medium">
                    <span className="truncate">{d.name}</span>
                    {d.is_archived && <Badge variant="secondary" className="shrink-0">Archived</Badge>}
                  </div>
                  <div className="text-sm text-muted-foreground">{about(d)}</div>
                  <div className="text-xs text-muted-foreground">{d.user_name ? `Signs in as ${d.user_name}` : "No login"}</div>
                </div>
                {canEdit && (
                  <RowActions
                    actions={[
                      { label: "Edit", icon: Edit2, onClick: () => open(d) },
                      { label: "Create login", icon: KeyRound, onClick: () => open(d, NEW), hidden: !!d.user_id || d.is_archived || !mayAddLogin },
                      { label: d.is_archived ? "Restore" : "Archive", icon: d.is_archived ? ArchiveRestore : Archive, onClick: () => void archive(d) },
                      { label: "Delete", icon: Trash2, onClick: () => void remove(d), destructive: true },
                    ]}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{form?.id ? `Edit ${items?.find((d) => d.id === form.id)?.name ?? "doctor"}` : "Add a doctor"}</DialogTitle>
            <DialogDescription>{form?.id ? "Changes apply to new tokens." : "They join your staff and can sign in straight away."}</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-4">
              <div className="space-y-1.5"><Label htmlFor="doc-name">Name</Label>
                <Input id="doc-name" autoFocus value={form.name} placeholder="Dr Ayesha Khan" onChange={(e) => set({ name: e.target.value })} /></div>
              {consults && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5"><Label htmlFor="doc-fee">Consultation fee ({currency})</Label>
                      <Input id="doc-fee" inputMode="decimal" value={form.fee} placeholder={tokens ? "The hospital's fee" : "0"} onChange={(e) => set({ fee: e.target.value.replace(/[^\d.]/g, "") })} /></div>
                    <div className="space-y-1.5"><Label htmlFor="doc-room">Room</Label>
                      <Input id="doc-room" value={form.room} placeholder="3" onChange={(e) => set({ room: e.target.value })} /></div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Days they see patients</Label>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days they see patients">
                      {WEEKDAYS.map((w, i) => {
                        const on = form.days.includes(i);
                        return <Button key={w} type="button" size="sm" data-enter-skip aria-pressed={on} variant={on ? "default" : "outline"} onClick={() => set({ days: on ? form.days.filter((x) => x !== i) : [...form.days, i] })}>{w}</Button>;
                      })}
                    </div>
                    {!form.days.length && <p className="text-xs text-muted-foreground">None picked means every day.</p>}
                  </div>
                  <div className="space-y-1.5"><Label htmlFor="doc-hours">Hours</Label>
                    <Input id="doc-hours" value={form.hours} placeholder="5 pm to 9 pm" onChange={(e) => set({ hours: e.target.value })} /></div>
                </>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="doc-login">Login</Label>
                <Select value={form.login} onValueChange={(login) => set({ login })}>
                  <SelectTrigger id="doc-login"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {mayAddLogin && !items?.find((d) => d.id === form.id)?.user_id && <SelectItem value={NEW}>Make a new login</SelectItem>}
                    <SelectItem value={NONE}>No login</SelectItem>
                    {linkable.map((l) => <SelectItem key={l.id} value={l.id}>{l.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  {form.login === NEW ? "They get the Doctor role: their patients and consultations, not your till, stock or accounts. Change it under Staff → Roles."
                    : form.login === NONE ? "They are on the list, and someone else writes for them." : "This staff login opens on this doctor's patients. Its role must have Consultations ticked."}
                </p>
              </div>
              {form.login === NEW && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5"><Label htmlFor="doc-user">Username</Label>
                    <Input id="doc-user" autoComplete="off" value={form.username} placeholder="From their name" onChange={(e) => set({ username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })} /></div>
                  <div className="space-y-1.5"><Label htmlFor="doc-pass">Password</Label>
                    <Input id="doc-pass" autoComplete="off" value={form.password} placeholder="Made for you" onChange={(e) => set({ password: e.target.value })} /></div>
                </div>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancel</Button>
            <Button disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!made} onOpenChange={(o) => !o && setMade(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{made?.name} can sign in now</DialogTitle>
            <DialogDescription>Give them these. The password is not shown again. They can change it in Settings.</DialogDescription>
          </DialogHeader>
          {made && ([["Username", made.username], ["Password", made.password]] as const).map(([label, value]) => (
            <div key={label} className="space-y-1">
              <div className="text-xs text-muted-foreground">{label}</div>
              <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 font-mono">
                <span className="break-all">{value}</span>
                <Button variant="ghost" size="icon" aria-label={`Copy ${label.toLowerCase()}`} onClick={() => { void navigator.clipboard.writeText(value); toast.success("Copied"); }}><Copy className="size-4" /></Button>
              </div>
            </div>
          ))}
          <DialogFooter><Button onClick={() => setMade(null)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>
      {dialog}
    </div>
  );
}
