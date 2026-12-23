import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Plus, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/DateInput";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useShop } from "@/contexts/ShopContext";
import { fmtDate, dateFormatOf } from "@/lib/date-format";
import { SHIFT_LABEL, SHIFT_TYPES, type ShiftType } from "@/lib/shifts";
import type { RosterWeek, RostersApi } from "@/lib/rosters";

/** The error of a failed result. Read loosely: the desktop compiles with
 *  strict off, where TypeScript won't narrow the ok/error union. */
const failure = (r: { ok: boolean }) => (r as { error?: string }).error ?? "Something went wrong";

/** Monday of the week a day falls in, counted in plain days. */
function weekStart(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const at = new Date(Date.UTC(y, m - 1, d));
  // getUTCDay: 0 = Sunday. Shops here start the week on Monday.
  const shift = (at.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(y, m - 1, d - shift)).toISOString().slice(0, 10);
}

const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const SHIFT_CHIP: Record<ShiftType, string> = {
  morning: "bg-amber-500/10 text-amber-700 border-amber-500/30",
  evening: "bg-orange-500/10 text-orange-700 border-orange-500/30",
  night: "bg-indigo-500/10 text-indigo-700 border-indigo-500/30",
};

export function RostersScreen({ api }: { api: RostersApi }) {
  const { currentShop } = useShop();
  const df = dateFormatOf(currentShop?.date_format);

  const [from, setFrom] = useState(() => weekStart(todayISO()));
  const [week, setWeek] = useState<RosterWeek | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState<{ employee_id: string; day: string } | null>(null);
  const [shift, setShift] = useState<ShiftType>("morning");
  const [fill, setFill] = useState<{ open: boolean; ids: string[]; shift: ShiftType }>({
    open: false, ids: [], shift: "morning",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setWeek(await api.week(from));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not load the roster.");
    } finally {
      setLoading(false);
    }
  }, [api, from]);

  useEffect(() => {
    load();
  }, [load]);

  /** Shifts keyed by "employee|day", so a cell is one lookup. */
  const byCell = useMemo(() => {
    const m = new Map<string, RosterWeek["rosters"]>();
    for (const r of week?.rosters ?? []) {
      const key = `${r.employee_id}|${r.shift_date}`;
      m.set(key, [...(m.get(key) ?? []), r]);
    }
    return m;
  }, [week]);

  const add = async () => {
    if (!adding) return;
    setBusy(true);
    const res = await api.save({
      employee_id: adding.employee_id,
      shift_date: adding.day,
      shift_type: shift,
    });
    setBusy(false);
    if (!res.ok) return toast.error(failure(res));
    setAdding(null);
    load();
  };

  const remove = async (id: string) => {
    setBusy(true);
    const res = await api.remove(id);
    setBusy(false);
    if (!res.ok) return toast.error(failure(res));
    load();
  };

  const doFill = async () => {
    if (!week) return;
    setBusy(true);
    const res = await api.bulk({
      employee_ids: fill.ids,
      days: week.days,
      shift_type: fill.shift,
    });
    setBusy(false);
    if (!res.ok) return toast.error(failure(res));
    toast.success(
      res.added
        ? `Rostered ${res.added} shift${res.added === 1 ? "" : "s"}${res.skipped ? `, ${res.skipped} already set` : ""}`
        : "Everyone was already on those shifts",
    );
    setFill({ open: false, ids: [], shift: "morning" });
    load();
  };

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Rosters</h1>
          <p className="text-sm text-muted-foreground">
            Who is on which shift. Attendance is judged against this.
          </p>
        </div>
        <Button
          variant="outline"
          onClick={() => setFill({ open: true, ids: week?.employees.map((e) => e.id) ?? [], shift: "morning" })}
          disabled={!week?.employees.length}
        >
          <Users className="me-1 h-4 w-4" /> Fill the week
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-base">
              {week ? `${fmtDate(week.days[0], df)} – ${fmtDate(week.days[6], df)}` : "Week"}
            </CardTitle>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setFrom(addDays(from, -7))}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <DateInput
                value={from}
                onChange={(e) => e.target.value && setFrom(weekStart(e.target.value))}
                className="w-40"
              />
              <Button size="sm" variant="outline" onClick={() => setFrom(addDays(from, 7))}>
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setFrom(weekStart(todayISO()))}>
                This week
              </Button>
            </div>
          </div>
          {week && (
            <p className="pt-1 text-xs text-muted-foreground">
              {SHIFT_TYPES.map((s) => `${SHIFT_LABEL[s]} ${week.shift_times[s].start}–${week.shift_times[s].end}`).join(" · ")}
              {" · "}{week.shift_times.grace_minutes} minutes&apos; grace
            </p>
          )}
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : !week?.employees.length ? (
            <p className="text-sm text-muted-foreground">
              Nobody is on the payroll yet. Add people under Payroll and they will appear here.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="p-2 text-start font-medium">Name</th>
                    {week.days.map((d) => (
                      <th key={d} className="p-2 text-start font-medium">
                        {new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, {
                          weekday: "short", timeZone: "UTC",
                        })}
                        <div className="font-normal normal-case text-muted-foreground">
                          {d.slice(8)}/{d.slice(5, 7)}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {week.employees.map((e) => (
                    <tr key={e.id} className="border-b last:border-0">
                      <td className="p-2 font-medium">{e.name}</td>
                      {week.days.map((d) => {
                        const cells = byCell.get(`${e.id}|${d}`) ?? [];
                        return (
                          <td key={d} className="p-1 align-top">
                            <div className="flex flex-col gap-1">
                              {cells.map((c) => (
                                <Badge
                                  key={c.id}
                                  variant="outline"
                                  className={`group justify-between gap-1 ${SHIFT_CHIP[c.shift_type as ShiftType] ?? ""}`}
                                >
                                  {SHIFT_LABEL[c.shift_type as ShiftType] ?? c.shift_type}
                                  <button
                                    type="button"
                                    className="opacity-50 transition hover:opacity-100"
                                    onClick={() => remove(c.id)}
                                    disabled={busy}
                                    aria-label="Remove this shift"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                </Badge>
                              ))}
                              <button
                                type="button"
                                className="rounded border border-dashed p-1 text-xs text-muted-foreground transition hover:bg-accent"
                                onClick={() => { setAdding({ employee_id: e.id, day: d }); setShift("morning"); }}
                              >
                                <Plus className="mx-auto h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!adding} onOpenChange={(o) => !o && setAdding(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              Add a shift{adding ? ` — ${fmtDate(adding.day, df)}` : ""}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label>Shift</Label>
            <Select value={shift} onValueChange={(v) => setShift(v as ShiftType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {SHIFT_TYPES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {SHIFT_LABEL[s]}
                    {week ? ` (${week.shift_times[s].start}–${week.shift_times[s].end})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAdding(null)}>Cancel</Button>
            <Button onClick={add} disabled={busy}>Add</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={fill.open} onOpenChange={(o) => setFill((f) => ({ ...f, open: o }))}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Fill the whole week</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Shift</Label>
              <Select
                value={fill.shift}
                onValueChange={(v) => setFill((f) => ({ ...f, shift: v as ShiftType }))}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SHIFT_TYPES.map((s) => (
                    <SelectItem key={s} value={s}>{SHIFT_LABEL[s]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Who</Label>
              <div className="max-h-56 space-y-2 overflow-y-auto rounded border p-2">
                {week?.employees.map((e) => (
                  <label key={e.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={fill.ids.includes(e.id)}
                      onCheckedChange={(c) =>
                        setFill((f) => ({
                          ...f,
                          ids: c ? [...f.ids, e.id] : f.ids.filter((x) => x !== e.id),
                        }))
                      }
                    />
                    {e.name}
                  </label>
                ))}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Shifts somebody is already on are left alone.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFill((f) => ({ ...f, open: false }))}>
              Cancel
            </Button>
            <Button onClick={doFill} disabled={busy || !fill.ids.length}>
              Fill {fill.ids.length ? `(${fill.ids.length})` : ""}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
