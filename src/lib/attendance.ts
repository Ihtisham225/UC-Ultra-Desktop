/**
 * The attendance register: who came in, when, and how late.
 *
 * The DTOs and the screen's api live here rather than in its server actions, so
 * the screen itself can be shared with the desktop terminal. ⚠️ They cannot be
 * exported from a `"use server"` module: Next turns every export of one into a
 * server reference and evaluates it as a value.
 */

import type { shiftTimesOf } from "@/lib/shifts";

export interface AttendanceDto {
  id: string;
  employee_id: string;
  employee_name: string;
  attendance_date: string;
  status: string;
  check_in_at: string | null;
  check_out_at: string | null;
  shift_type: string | null;
  notes: string | null;
  is_late: boolean;
  is_early_leave: boolean;
  is_overtime: boolean;
  minutes_late: number;
  minutes_early: number;
}

export interface AttendanceDaySheet {
  day: string;
  /** Everyone on the payroll, whether or not they have a record for the day. */
  rows: {
    employee_id: string;
    name: string;
    /** The shift they were rostered on, if any. */
    shift_type: string | null;
    roster_id: string | null;
    /** On approved leave covering this day. */
    on_leave: string | null;
    record: AttendanceDto | null;
  }[];
  shift_times: ReturnType<typeof shiftTimesOf>;
  present: number;
  absent: number;
  on_leave: number;
  late: number;
}

export interface MyAttendance {
  /** Null when the signed-in person is not on the payroll. */
  employee_id: string | null;
  employee_name: string | null;
  day: string;
  shift_type: string | null;
  shift_start: string | null;
  shift_end: string | null;
  today: AttendanceDto | null;
  history: AttendanceDto[];
  shift_times: ReturnType<typeof shiftTimesOf>;
}

type Saved = { ok: true; id: string } | { ok: false; error: string };
type Done = { ok: true } | { ok: false; error: string };

/** What a record can say happened. */
export type AttendanceStatus = "present" | "absent" | "leave";

/**
 * Each app passes its own: server actions on the web, `rpc()` on a terminal.
 *
 * ⚠️ Every verdict (late, early, overtime) is formed on the SERVER from the
 * shop's own shift hours — see lib/shifts. A terminal working them out itself
 * could show a figure its own payslip contradicts.
 *
 * ⚠️ `checkIn` / `checkOut` can come back refused-but-confirmable: the person
 * is late, and `confirm_late` says by how much so the screen can ask them to
 * acknowledge it rather than silently recording it.
 */
export interface AttendanceApi {
  mine: () => Promise<MyAttendance>;
  daySheet: (day: string) => Promise<AttendanceDaySheet>;
  save: (input: {
    employee_id: string;
    day: string;
    status: AttendanceStatus;
    check_in_at?: string | null;
    check_out_at?: string | null;
    shift_type?: string | null;
    notes?: string | null;
  }) => Promise<Saved>;
  remove: (id: string) => Promise<Done>;
  checkIn: (opts?: { acknowledge_late?: boolean }) => Promise<
    | { ok: true; late: boolean; minutes_late: number }
    | { ok: false; error: string; confirm_late?: { minutes_late: number; shift_start: string } }
  >;
  checkOut: (opts?: { acknowledge_early?: boolean }) => Promise<
    | { ok: true; early: boolean; minutes_early: number; overtime: boolean }
    | { ok: false; error: string; confirm_early?: { minutes_early: number; shift_end: string } }
  >;
}
