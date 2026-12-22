/**
 * Who is on which shift, by the week.
 *
 * The DTOs and the screen's api live here rather than in its server actions, so
 * the screen itself can be shared with the desktop terminal. ⚠️ They cannot be
 * exported from a `"use server"` module: Next turns every export of one into a
 * server reference and evaluates it as a value.
 */

import type { shiftTimesOf } from "@/lib/shifts";

export interface RosterDto {
  id: string;
  employee_id: string;
  employee_name: string;
  shift_date: string;
  shift_type: string;
  notes: string | null;
}

export interface RosterWeek {
  /** The seven days shown, as plain days. */
  days: string[];
  employees: { id: string; name: string }[];
  rosters: RosterDto[];
  shift_times: ReturnType<typeof shiftTimesOf>;
}

type Saved = { ok: true; id: string } | { ok: false; error: string };
type Done = { ok: true } | { ok: false; error: string };

/** Each app passes its own: server actions on the web, `rpc()` on a terminal. */
export interface RostersApi {
  week: (from: string) => Promise<RosterWeek>;
  save: (input: {
    id?: string | null;
    employee_id: string;
    shift_date: string;
    shift_type: string;
    notes?: string | null;
  }) => Promise<Saved>;
  /** Fill a stretch of the week for several people at once. */
  bulk: (input: {
    employee_ids: string[];
    days: string[];
    shift_type: string;
  }) => Promise<{ ok: true; added: number; skipped: number } | { ok: false; error: string }>;
  remove: (id: string) => Promise<Done>;
}
