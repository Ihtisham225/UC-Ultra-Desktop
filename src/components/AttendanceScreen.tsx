import { businessWords } from "@/lib/business-word";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  CalendarCheck, Check, Clock, LogIn, LogOut, Pencil, Trash2, UserX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DateInput } from "@/components/DateInput";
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
import { SHIFT_LABEL, SHIFT_TYPES, formatMinutes, type ShiftType } from "@/lib/shifts";
import type { AttendanceApi, AttendanceDaySheet, MyAttendance } from "@/lib/attendance";

/** The error of a failed result. Read loosely: the desktop compiles with
 *  strict off, where TypeScript won't narrow the ok/error union. */
const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";

/** The shift detail a refusal carries when the person may go ahead anyway.
 *  Read loosely for the same reason as `failure`. */
const confirmable = <T,>(r: { ok: boolean }, key: "confirm_late" | "confirm_early") =>
  (r as Record<string, unknown>)[key] as T | undefined;

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const timeOf = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—";

/** The <input type="time"> value for an instant, in the browser's own hours. */
const timeValue = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** Put a wall-clock time back onto a day, as an instant. */
const instantOn = (day: string, hhmm: string) => {
  if (!hhmm) return null;
  const [y, m, d] = day.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  return new Date(y, m - 1, d, hh, mm).toISOString();
};

const STATUS_BADGE: Record<string, string> = {
  present: "bg-emerald-500/10 text-emerald-600 border-emerald-500/30",
  absent: "bg-rose-500/10 text-rose-600 border-rose-500/30",
  leave: "bg-sky-500/10 text-sky-600 border-sky-500/30",
};

interface EditState {
  employee_id: string;
  name: string;
  status: "present" | "absent" | "leave";
  check_in: string;
  check_out: string;
  shift_type: string;
  notes: string;
  existing_id: string | null;
}

export function AttendanceScreen({ api }: { api: AttendanceApi }) {
  const { currentShop, role } = useShop();
  const canManage = role === "owner" || role === "manager";
  const df = dateFormatOf(currentShop?.date_format);

  const [day, setDay] = useState(todayISO);
  const [sheet, setSheet] = useState<AttendanceDaySheet | null>(null);
  const [mine, setMine] = useState<MyAttendance | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<EditState | null>(null);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  const [confirmLate, setConfirmLate] = useState<{ minutes_late: number; shift_start: string } | null>(null);
  const [confirmEarly, setConfirmEarly] = useState<{ minutes_early: number; shift_end: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [m, s] = await Promise.all([
        api.mine(),
        canManage ? api.daySheet(day) : Promise.resolve(null),
      ]);
      setMine(m);
      setSheet(s);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load the register.");
    } finally {
      setLoading(false);
    }
  }, [day, canManage]);

  useEffect(() => {
    load();
  }, [load]);

  const doCheckIn = async (acknowledge = false) => {
    setBusy(true);
    const res = await api.checkIn({ acknowledge_late: acknowledge });
    setBusy(false);
    if (!res.ok) {
      const late = confirmable<{ minutes_late: number; shift_start: string }>(res, "confirm_late");
      if (late) return setConfirmLate(late);
      return toast.error(failure(res));
    }
    setConfirmLate(null);
    toast.success(res.late ? `Checked in — ${formatMinutes(res.minutes_late)} late` : "Checked in");
    load();
  };

  const doCheckOut = async (acknowledge = false) => {
    setBusy(true);
    const res = await api.checkOut({ acknowledge_early: acknowledge });
    setBusy(false);
    if (!res.ok) {
      const early = confirmable<{ minutes_early: number; shift_end: string }>(res, "confirm_early");
      if (early) return setConfirmEarly(early);
      return toast.error(failure(res));
    }
    setConfirmEarly(null);
    toast.success(
      res.early
        ? `Checked out — ${formatMinutes(res.minutes_early)} early`
        : res.overtime
          ? "Checked out, overtime recorded"
          : "Checked out",
    );
    load();
  };

  const save = async () => {
    if (!edit) return;
    setBusy(true);
    const res = await api.save({
      employee_id: edit.employee_id,
      day,
      status: edit.status,
      check_in_at: instantOn(day, edit.check_in),
      check_out_at: instantOn(day, edit.check_out),
      shift_type: edit.shift_type || null,
      notes: edit.notes,
    });
    setBusy(false);
    if (!res.ok) return toast.error(failure(res));
    toast.success(`Saved ${edit.name}'s day`);
    setEdit(null);
    load();
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    const res = await api.remove(removing.id);
    setBusy(false);
    if (!res.ok) return toast.error(failure(res));
    toast.success("Record removed");
    setRemoving(null);
    load();
  };

  const mark = async (employeeId: string, name: string, status: "present" | "absent") => {
    setBusy(true);
    const res = await api.save({ employee_id: employeeId, day, status });
    setBusy(false);
    if (!res.ok) return toast.error(failure(res));
    toast.success(`${name} marked ${status}`);
    load();
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Attendance</h1>
        <p className="text-sm text-muted-foreground">
          Who was in, when they arrived and when they left.
        </p>
      </div>

      {/* Your own day */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarCheck className="h-4 w-4" /> Your day
          </CardTitle>
        </CardHeader>
        <CardContent>
          {!mine ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : !mine.employee_id ? (
            <p className="text-sm text-muted-foreground">
              You are not on this {businessWords().one}&apos;s payroll, so there is nothing to check into. A manager
              can add you under Payroll.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="text-sm">
                  <span className="font-medium">{mine.employee_name}</span>
                  <span className="text-muted-foreground"> · {fmtDate(mine.day, df)}</span>
                </div>
                {mine.shift_type ? (
                  <Badge variant="outline" className="gap-1">
                    <Clock className="h-3 w-3" />
                    {SHIFT_LABEL[mine.shift_type as ShiftType] ?? mine.shift_type}
                    {mine.shift_start ? ` ${mine.shift_start}–${mine.shift_end}` : ""}
                  </Badge>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    No shift rostered for today — nothing to be late for.
                  </span>
                )}
                {mine.today?.is_late && (
                  <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-amber-600">
                    {formatMinutes(mine.today.minutes_late)} late
                  </Badge>
                )}
                {mine.today?.is_early_leave && (
                  <Badge variant="outline" className="border-amber-500/30 bg-amber-500/10 text-amber-600">
                    Left {formatMinutes(mine.today.minutes_early)} early
                  </Badge>
                )}
                {mine.today?.is_overtime && (
                  <Badge variant="outline" className="border-sky-500/30 bg-sky-500/10 text-sky-600">
                    Overtime
                  </Badge>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="text-sm text-muted-foreground">
                  In <span className="font-medium text-foreground">{timeOf(mine.today?.check_in_at ?? null)}</span>
                  {"  ·  "}
                  Out <span className="font-medium text-foreground">{timeOf(mine.today?.check_out_at ?? null)}</span>
                </div>
                <div className="ms-auto flex gap-2">
                  <Button size="sm" disabled={busy || !!mine.today?.check_in_at} onClick={() => doCheckIn()}>
                    <LogIn className="me-1 h-4 w-4" /> Check in
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || !mine.today?.check_in_at || !!mine.today?.check_out_at}
                    onClick={() => doCheckOut()}
                  >
                    <LogOut className="me-1 h-4 w-4" /> Check out
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* The day sheet */}
      {canManage && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CardTitle className="text-base">The register</CardTitle>
              <div className="flex items-center gap-2">
                <Label htmlFor="att-day" className="text-xs text-muted-foreground">Day</Label>
                <DateInput
                  id="att-day"
                  value={day}
                  onChange={(e) => e.target.value && setDay(e.target.value)}
                  className="w-40"
                />
              </div>
            </div>
            {sheet && (
              <div className="flex flex-wrap gap-4 pt-2 text-xs text-muted-foreground">
                <span>Present <strong className="text-emerald-600">{sheet.present}</strong></span>
                <span>Absent <strong className="text-rose-600">{sheet.absent}</strong></span>
                <span>On leave <strong className="text-sky-600">{sheet.on_leave}</strong></span>
                <span>Late <strong className="text-amber-600">{sheet.late}</strong></span>
              </div>
            )}
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="text-sm text-muted-foreground">Loading…</p>
            ) : !sheet?.rows.length ? (
              <p className="text-sm text-muted-foreground">
                Nobody is on the payroll yet. Add people under Payroll and they will appear here.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b text-xs uppercase text-muted-foreground">
                    <tr>
                      <th className="p-2 text-start font-medium">Name</th>
                      <th className="p-2 text-start font-medium">Shift</th>
                      <th className="p-2 text-start font-medium">Status</th>
                      <th className="p-2 text-start font-medium">In</th>
                      <th className="p-2 text-start font-medium">Out</th>
                      <th className="p-2 text-end font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sheet.rows.map((r) => (
                      <tr key={r.employee_id} className="border-b last:border-0">
                        <td className="p-2">
                          <div className="font-medium">{r.name}</div>
                          {r.on_leave && (
                            <div className="text-xs text-sky-600">On {r.on_leave} leave</div>
                          )}
                          {r.record?.notes && (
                            <div className="text-xs text-muted-foreground">{r.record.notes}</div>
                          )}
                        </td>
                        <td className="p-2 text-muted-foreground">
                          {r.shift_type ? SHIFT_LABEL[r.shift_type as ShiftType] ?? r.shift_type : "—"}
                        </td>
                        <td className="p-2">
                          {r.record ? (
                            <div className="flex flex-wrap items-center gap-1">
                              <Badge variant="outline" className={STATUS_BADGE[r.record.status] ?? ""}>
                                {r.record.status}
                              </Badge>
                              {r.record.is_late && (
                                <span className="text-xs text-amber-600">
                                  {formatMinutes(r.record.minutes_late)} late
                                </span>
                              )}
                              {r.record.is_early_leave && (
                                <span className="text-xs text-amber-600">
                                  −{formatMinutes(r.record.minutes_early)}
                                </span>
                              )}
                              {r.record.is_overtime && (
                                <span className="text-xs text-sky-600">OT</span>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">Not marked</span>
                          )}
                        </td>
                        <td className="p-2 tabular-nums">{timeOf(r.record?.check_in_at ?? null)}</td>
                        <td className="p-2 tabular-nums">{timeOf(r.record?.check_out_at ?? null)}</td>
                        <td className="p-2">
                          <div className="flex justify-end gap-1">
                            {!r.record && (
                              <>
                                <Button
                                  size="sm" variant="ghost" disabled={busy}
                                  onClick={() => mark(r.employee_id, r.name, "present")}
                                  title="Mark present"
                                >
                                  <Check className="h-4 w-4 text-emerald-600" />
                                </Button>
                                <Button
                                  size="sm" variant="ghost" disabled={busy}
                                  onClick={() => mark(r.employee_id, r.name, "absent")}
                                  title="Mark absent"
                                >
                                  <UserX className="h-4 w-4 text-rose-600" />
                                </Button>
                              </>
                            )}
                            <Button
                              size="sm" variant="ghost"
                              onClick={() =>
                                setEdit({
                                  employee_id: r.employee_id,
                                  name: r.name,
                                  status: (r.record?.status as EditState["status"]) ?? "present",
                                  check_in: timeValue(r.record?.check_in_at ?? null),
                                  check_out: timeValue(r.record?.check_out_at ?? null),
                                  shift_type: r.record?.shift_type ?? r.shift_type ?? "",
                                  notes: r.record?.notes ?? "",
                                  existing_id: r.record?.id ?? null,
                                })
                              }
                              title="Edit"
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            {r.record && (
                              <Button
                                size="sm" variant="ghost"
                                onClick={() => setRemoving({ id: r.record!.id, name: r.name })}
                                title="Remove"
                              >
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            )}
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
      )}

      {/* Your history */}
      {mine?.history.length ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Your last 60 days</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="p-2 text-start font-medium">Date</th>
                    <th className="p-2 text-start font-medium">Status</th>
                    <th className="p-2 text-start font-medium">In</th>
                    <th className="p-2 text-start font-medium">Out</th>
                    <th className="p-2 text-start font-medium">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {mine.history.map((h) => (
                    <tr key={h.id} className="border-b last:border-0">
                      <td className="p-2">{fmtDate(h.attendance_date, df)}</td>
                      <td className="p-2">
                        <Badge variant="outline" className={STATUS_BADGE[h.status] ?? ""}>
                          {h.status}
                        </Badge>
                        {h.is_late && (
                          <span className="ms-1 text-xs text-amber-600">
                            {formatMinutes(h.minutes_late)} late
                          </span>
                        )}
                      </td>
                      <td className="p-2 tabular-nums">{timeOf(h.check_in_at)}</td>
                      <td className="p-2 tabular-nums">{timeOf(h.check_out_at)}</td>
                      <td className="p-2 text-muted-foreground">{h.notes ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Edit one person's day */}
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{edit?.name} — {fmtDate(day, df)}</DialogTitle>
          </DialogHeader>
          {edit && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select
                  value={edit.status}
                  onValueChange={(v) => setEdit({ ...edit, status: v as EditState["status"] })}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="present">Present</SelectItem>
                    <SelectItem value="absent">Absent</SelectItem>
                    <SelectItem value="leave">On leave</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {edit.status === "present" && (
                <>
                  <div className="space-y-1.5">
                    <Label>Shift</Label>
                    <Select
                      value={edit.shift_type || "none"}
                      onValueChange={(v) => setEdit({ ...edit, shift_type: v === "none" ? "" : v })}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No shift</SelectItem>
                        {SHIFT_TYPES.map((s) => (
                          <SelectItem key={s} value={s}>
                            {SHIFT_LABEL[s]}
                            {sheet ? ` (${sheet.shift_times[s].start}–${sheet.shift_times[s].end})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      Late and early leave are worked out against this shift.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="in">Checked in</Label>
                      <Input
                        id="in" type="time" value={edit.check_in}
                        onChange={(e) => setEdit({ ...edit, check_in: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="out">Checked out</Label>
                      <Input
                        id="out" type="time" value={edit.check_out}
                        onChange={(e) => setEdit({ ...edit, check_out: e.target.value })}
                      />
                    </div>
                  </div>
                </>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="notes">Notes</Label>
                <Textarea
                  id="notes" rows={2} value={edit.notes}
                  onChange={(e) => setEdit({ ...edit, notes: e.target.value })}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>Cancel</Button>
            <Button onClick={save} disabled={busy}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.name}&apos;s record?</AlertDialogTitle>
            <AlertDialogDescription>
              The day goes back to being unmarked, which is not the same as being marked absent —
              an unmarked day costs nobody anything on a payslip.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={remove}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmLate} onOpenChange={(o) => !o && setConfirmLate(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>You are checking in late</AlertDialogTitle>
            <AlertDialogDescription>
              Your shift started at {confirmLate?.shift_start} —{" "}
              {confirmLate ? formatMinutes(confirmLate.minutes_late) : ""} ago. Checking in now will
              be recorded as late.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Not yet</AlertDialogCancel>
            <AlertDialogAction onClick={() => doCheckIn(true)}>Check in (late)</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!confirmEarly} onOpenChange={(o) => !o && setConfirmEarly(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leaving before your shift ends?</AlertDialogTitle>
            <AlertDialogDescription>
              Your shift ends at {confirmEarly?.shift_end} —{" "}
              {confirmEarly ? formatMinutes(confirmEarly.minutes_early) : ""} from now. You will be
              recorded as leaving early.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay</AlertDialogCancel>
            <AlertDialogAction onClick={() => doCheckOut(true)}>Check out early</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
