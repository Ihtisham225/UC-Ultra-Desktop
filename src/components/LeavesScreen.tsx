import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { CalendarOff, Check, Pencil, Plus, Settings2, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { DateInput } from "@/components/DateInput";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useShop } from "@/contexts/ShopContext";
import { fmtDate, dateFormatOf } from "@/lib/date-format";
import { countLeaveDays, LEAVE_STATUS_LABEL, type LeaveStatus } from "@/lib/leaves";
import type { LeaveBalanceRow, LeaveDto, LeaveTypeDto, LeavesApi } from "@/lib/leaves";

/** The error of a failed result. Read loosely: the desktop compiles with
 *  strict off, where TypeScript won't narrow the ok/error union. */
const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const STATUS_BADGE: Record<string, string> = {
  pending: "bg-amber-500/10 text-amber-600 border-amber-500/30",
  approved: "bg-emerald-500/10 text-emerald-600 border-emerald-500/30",
  rejected: "bg-rose-500/10 text-rose-600 border-rose-500/30",
  cancelled: "bg-muted text-muted-foreground",
};

interface FormState {
  id: string | null;
  employee_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  is_half_day: boolean;
  reason: string;
}

const blankForm = (): FormState => ({
  id: null, employee_id: "", leave_type_id: "", start_date: todayISO(),
  end_date: todayISO(), is_half_day: false, reason: "",
});

export function LeavesScreen({ api }: { api: LeavesApi }) {
  const { currentShop, role } = useShop();
  const canManage = role === "owner" || role === "manager";
  const df = dateFormatOf(currentShop?.date_format);

  const [leaves, setLeaves] = useState<LeaveDto[]>([]);
  const [mine, setMine] = useState<LeaveDto[]>([]);
  const [types, setTypes] = useState<LeaveTypeDto[]>([]);
  const [balances, setBalances] = useState<LeaveBalanceRow[]>([]);
  const [staff, setStaff] = useState<{ id: string; name: string }[]>([]);
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<FormState | null>(null);
  const [removing, setRemoving] = useState<LeaveDto | null>(null);
  const [typeForm, setTypeForm] = useState<{
    id: string | null; name: string; annual_quota: string; is_paid: boolean;
  } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [t, m] = await Promise.all([api.listTypes(), api.mine()]);
      setTypes(t);
      setMine(m);
      if (canManage) {
        const [l, b, p] = await Promise.all([
          api.list({ status }),
          api.balances(),
          api.staff(),
        ]);
        setLeaves(l);
        setBalances(b);
        setStaff(p);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load the leave register.");
    } finally {
      setLoading(false);
    }
  }, [api, canManage, status]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    if (!form) return;
    setBusy(true);
    const res = await api.save({
      id: form.id,
      employee_id: form.employee_id || null,
      leave_type_id: form.leave_type_id || null,
      start_date: form.start_date,
      end_date: form.end_date,
      is_half_day: form.is_half_day,
      reason: form.reason,
    });
    setBusy(false);
    if (!res.ok) return toast.error(failure(res));
    toast.success(`Leave saved — ${res.total_days} day${res.total_days === 1 ? "" : "s"}`);
    setForm(null);
    load();
  };

  const review = async (id: string, next: LeaveStatus) => {
    setBusy(true);
    const res = await api.review(id, next);
    setBusy(false);
    if (!res.ok) return toast.error(failure(res));
    toast.success(LEAVE_STATUS_LABEL[next]);
    load();
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    const res = await api.remove(removing.id);
    setBusy(false);
    if (!res.ok) return toast.error(failure(res));
    toast.success("Leave removed");
    setRemoving(null);
    load();
  };

  const saveType = async () => {
    if (!typeForm) return;
    setBusy(true);
    const res = await api.saveType({
      id: typeForm.id,
      name: typeForm.name,
      annual_quota: Number(typeForm.annual_quota) || 0,
      is_paid: typeForm.is_paid,
    });
    setBusy(false);
    if (!res.ok) return toast.error(failure(res));
    toast.success("Leave type saved");
    setTypeForm(null);
    load();
  };

  const removeType = async (t: LeaveTypeDto) => {
    setBusy(true);
    const res = await api.removeType(t.id);
    setBusy(false);
    if (!res.ok) {
      // Refused because leave was taken under it — archiving is the way out.
      toast.error(failure(res));
      return;
    }
    toast.success(`${t.name} deleted`);
    load();
  };

  const archiveType = async (t: LeaveTypeDto) => {
    setBusy(true);
    const res = await api.setTypeArchived(t.id, !t.is_archived);
    setBusy(false);
    if (!res.ok) return toast.error(failure(res));
    load();
  };

  const seed = async () => {
    setBusy(true);
    const res = await api.seedTypes();
    setBusy(false);
    toast.success(res.added ? `Added ${res.added} leave types` : "They were already there");
    load();
  };

  const rows = (list: LeaveDto[], showWho: boolean) => (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="border-b text-xs uppercase text-muted-foreground">
          <tr>
            {showWho && <th className="p-2 text-start font-medium">Who</th>}
            <th className="p-2 text-start font-medium">Kind</th>
            <th className="p-2 text-start font-medium">From</th>
            <th className="p-2 text-start font-medium">To</th>
            <th className="p-2 text-end font-medium">Days</th>
            <th className="p-2 text-start font-medium">Status</th>
            <th className="p-2 text-start font-medium">Reason</th>
            {canManage && <th className="p-2 text-end font-medium">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {list.map((l) => (
            <tr key={l.id} className="border-b last:border-0">
              {showWho && <td className="p-2 font-medium">{l.employee_name}</td>}
              <td className="p-2">{l.leave_type}</td>
              <td className="p-2">{fmtDate(l.start_date, df)}</td>
              <td className="p-2">{fmtDate(l.end_date, df)}</td>
              <td className="p-2 text-end tabular-nums">
                {l.total_days}{l.is_half_day ? " (half)" : ""}
              </td>
              <td className="p-2">
                <Badge variant="outline" className={STATUS_BADGE[l.status] ?? ""}>
                  {LEAVE_STATUS_LABEL[l.status as LeaveStatus] ?? l.status}
                </Badge>
              </td>
              <td className="p-2 text-muted-foreground">{l.reason ?? "—"}</td>
              {canManage && (
                <td className="p-2">
                  <div className="flex justify-end gap-1">
                    {l.status === "pending" && (
                      <>
                        <Button size="sm" variant="ghost" disabled={busy}
                          onClick={() => review(l.id, "approved")} title="Approve">
                          <Check className="h-4 w-4 text-emerald-600" />
                        </Button>
                        <Button size="sm" variant="ghost" disabled={busy}
                          onClick={() => review(l.id, "rejected")} title="Reject">
                          <X className="h-4 w-4 text-rose-600" />
                        </Button>
                      </>
                    )}
                    <Button size="sm" variant="ghost" title="Edit"
                      onClick={() =>
                        setForm({
                          id: l.id,
                          employee_id: l.employee_id,
                          leave_type_id: l.leave_type_id ?? "",
                          start_date: l.start_date,
                          end_date: l.end_date,
                          is_half_day: l.is_half_day,
                          reason: l.reason ?? "",
                        })
                      }>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="ghost" title="Remove" onClick={() => setRemoving(l)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Leaves</h1>
          <p className="text-sm text-muted-foreground">
            Who is away, for how long, and whether it was agreed.
          </p>
        </div>
        <Button onClick={() => setForm(blankForm())}>
          <Plus className="me-1 h-4 w-4" /> {canManage ? "Record leave" : "Ask for leave"}
        </Button>
      </div>

      <Tabs defaultValue={canManage ? "all" : "mine"}>
        <TabsList>
          {canManage && <TabsTrigger value="all">Everyone</TabsTrigger>}
          <TabsTrigger value="mine">Mine</TabsTrigger>
          {canManage && <TabsTrigger value="balances">Balances</TabsTrigger>}
          {canManage && <TabsTrigger value="types">Kinds of leave</TabsTrigger>}
        </TabsList>

        {canManage && (
          <TabsContent value="all" className="pt-4">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle className="text-base">All leave</CardTitle>
                  <Select value={status} onValueChange={setStatus}>
                    <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All</SelectItem>
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="approved">Approved</SelectItem>
                      <SelectItem value="rejected">Rejected</SelectItem>
                      <SelectItem value="cancelled">Cancelled</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>
              <CardContent>
                {loading ? (
                  <p className="text-sm text-muted-foreground">Loading…</p>
                ) : !leaves.length ? (
                  <p className="text-sm text-muted-foreground">Nothing recorded.</p>
                ) : (
                  rows(leaves, true)
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        <TabsContent value="mine" className="pt-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarOff className="h-4 w-4" /> Your leave
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!mine.length ? (
                <p className="text-sm text-muted-foreground">
                  You have no leave on record.
                </p>
              ) : (
                rows(mine, false)
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {canManage && (
          <TabsContent value="balances" className="pt-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  Taken this year ({new Date().getFullYear()})
                </CardTitle>
              </CardHeader>
              <CardContent>
                {!balances.length ? (
                  <p className="text-sm text-muted-foreground">Nobody is on the payroll yet.</p>
                ) : (
                  <div className="space-y-4">
                    {balances.map((b) => (
                      <div key={b.employee_id} className="rounded border p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium">{b.name}</span>
                          {b.pending > 0 && (
                            <Badge variant="outline" className={STATUS_BADGE.pending}>
                              {b.pending} day{b.pending === 1 ? "" : "s"} awaiting a decision
                            </Badge>
                          )}
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2 text-xs">
                          {b.taken.map((t) => (
                            <span
                              key={t.leave_type}
                              className={`rounded border px-2 py-1 ${
                                t.quota > 0 && t.days > t.quota
                                  ? "border-rose-500/30 bg-rose-500/10 text-rose-600"
                                  : "text-muted-foreground"
                              }`}
                            >
                              {t.leave_type}: <strong>{t.days}</strong>
                              {t.quota > 0 ? ` / ${t.quota}` : ""}
                              {!t.is_paid && " (unpaid)"}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {canManage && (
          <TabsContent value="types" className="pt-4">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Settings2 className="h-4 w-4" /> Kinds of leave
                  </CardTitle>
                  <div className="flex gap-2">
                    {!types.length && (
                      <Button size="sm" variant="outline" onClick={seed} disabled={busy}>
                        Add the usual four
                      </Button>
                    )}
                    <Button
                      size="sm"
                      onClick={() => setTypeForm({ id: null, name: "", annual_quota: "0", is_paid: true })}
                    >
                      <Plus className="me-1 h-4 w-4" /> Add
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {!types.length ? (
                  <p className="text-sm text-muted-foreground">
                    No kinds of leave yet. Unpaid kinds are what a payslip deducts for.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="border-b text-xs uppercase text-muted-foreground">
                        <tr>
                          <th className="p-2 text-start font-medium">Name</th>
                          <th className="p-2 text-end font-medium">Days a year</th>
                          <th className="p-2 text-start font-medium">Paid</th>
                          <th className="p-2 text-end font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {types.map((t) => (
                          <tr key={t.id} className="border-b last:border-0">
                            <td className="p-2 font-medium">{t.name}</td>
                            <td className="p-2 text-end tabular-nums">
                              {t.annual_quota > 0 ? t.annual_quota : "—"}
                            </td>
                            <td className="p-2">
                              {t.is_paid ? (
                                <Badge variant="outline" className={STATUS_BADGE.approved}>Paid</Badge>
                              ) : (
                                <Badge variant="outline" className={STATUS_BADGE.rejected}>Unpaid</Badge>
                              )}
                            </td>
                            <td className="p-2">
                              <div className="flex justify-end gap-1">
                                <Button
                                  size="sm" variant="ghost" title="Edit"
                                  onClick={() =>
                                    setTypeForm({
                                      id: t.id, name: t.name,
                                      annual_quota: String(t.annual_quota), is_paid: t.is_paid,
                                    })
                                  }
                                >
                                  <Pencil className="h-4 w-4" />
                                </Button>
                                <Button size="sm" variant="ghost" onClick={() => archiveType(t)} disabled={busy}>
                                  {t.is_archived ? "Restore" : "Archive"}
                                </Button>
                                <Button size="sm" variant="ghost" title="Delete" onClick={() => removeType(t)} disabled={busy}>
                                  <Trash2 className="h-4 w-4 text-destructive" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      {/* Request / record leave */}
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{form?.id ? "Change this leave" : canManage ? "Record leave" : "Ask for leave"}</DialogTitle>
          </DialogHeader>
          {form && (
            <div className="space-y-3">
              {canManage && (
                <div className="space-y-1.5">
                  <Label>Who</Label>
                  <Select
                    value={form.employee_id || "me"}
                    onValueChange={(v) => setForm({ ...form, employee_id: v === "me" ? "" : v })}
                  >
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="me">Me</SelectItem>
                      {staff.map((s) => (
                        <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Leave you record for somebody else is approved straight away. Your own starts as
                    a request.
                  </p>
                </div>
              )}
              <div className="space-y-1.5">
                <Label>Kind</Label>
                <Select
                  value={form.leave_type_id || "none"}
                  onValueChange={(v) => setForm({ ...form, leave_type_id: v === "none" ? "" : v })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Casual</SelectItem>
                    {types.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}{t.is_paid ? "" : " (unpaid)"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>From</Label>
                  <DateInput
                    value={form.start_date}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (!v) return;
                      setForm((f) =>
                        f ? { ...f, start_date: v, end_date: f.end_date < v ? v : f.end_date } : f,
                      );
                    }}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>To</Label>
                  <DateInput
                    value={form.end_date}
                    onChange={(e) => e.target.value && setForm({ ...form, end_date: e.target.value })}
                  />
                </div>
              </div>
              {form.start_date === form.end_date && (
                <label className="flex items-center justify-between rounded border p-3">
                  <div>
                    <div className="text-sm font-medium">Half day</div>
                    <div className="text-xs text-muted-foreground">
                      Counts as 0.5 of a day. Only for a single date.
                    </div>
                  </div>
                  <Switch
                    checked={form.is_half_day}
                    onCheckedChange={(c) => setForm({ ...form, is_half_day: c })}
                  />
                </label>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="reason">Reason</Label>
                <Textarea
                  id="reason" rows={2} value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                />
              </div>
              <p className="text-sm text-muted-foreground">
                {countLeaveDays(form.start_date, form.end_date, form.is_half_day)} day
                {countLeaveDays(form.start_date, form.end_date, form.is_half_day) === 1 ? "" : "s"} in all.
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancel</Button>
            <Button onClick={save} disabled={busy}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add / edit a kind of leave */}
      <Dialog open={!!typeForm} onOpenChange={(o) => !o && setTypeForm(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{typeForm?.id ? "Change this kind" : "Add a kind of leave"}</DialogTitle>
          </DialogHeader>
          {typeForm && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="tname">Name</Label>
                <Input
                  id="tname" value={typeForm.name}
                  onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })}
                  placeholder="Casual"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="quota">Days a year</Label>
                <Input
                  id="quota" type="number" min="0" step="0.5" value={typeForm.annual_quota}
                  onChange={(e) => setTypeForm({ ...typeForm, annual_quota: e.target.value })}
                />
                <p className="text-xs text-muted-foreground">0 means no limit is kept.</p>
              </div>
              <label className="flex items-center justify-between rounded border p-3">
                <div>
                  <div className="text-sm font-medium">Paid</div>
                  <div className="text-xs text-muted-foreground">
                    Unpaid leave is what a payslip deducts for.
                  </div>
                </div>
                <Switch
                  checked={typeForm.is_paid}
                  onCheckedChange={(c) => setTypeForm({ ...typeForm, is_paid: c })}
                />
              </label>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setTypeForm(null)}>Cancel</Button>
            <Button onClick={saveType} disabled={busy}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this leave?</AlertDialogTitle>
            <AlertDialogDescription>
              {removing?.employee_name}&apos;s {removing?.leave_type} leave from{" "}
              {removing ? fmtDate(removing.start_date, df) : ""} will be taken off the register.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={remove}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
