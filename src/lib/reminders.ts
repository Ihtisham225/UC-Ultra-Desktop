/**
 * Automatic ledger reminders on WhatsApp: when one is due and what the
 * settings look like. Each message sent uses one message credit.
 *
 * ⚠️ Nothing here may reach the phone app: credits are bought (App Store 3.1.1).
 * Pure. ⚠️ COPIED verbatim to the desktop.
 */
export interface ReminderSettings {
  enabled: boolean;
  /** Days before the due date; 0 = no early reminder. */
  before_days: number;
  on_due: boolean;
  /** Late: again every this many days; 0 = never. Stops after MAX_LATE_DAYS. */
  repeat_days: number;
  /** A bill with no due date counts as due this many days after it was made; 0 = never remind about it. */
  no_date_days: number;
  /** Below this, don't spend a message. */
  min_balance: number;
}
export const MAX_LATE_DAYS = 120;

const whole = (v: unknown, max: number, fallback: number) => {
  const n = Math.round(Number(v));
  return v === null || v === undefined || !Number.isFinite(n) ? fallback : Math.min(max, Math.max(0, n));
};
/** The stored json, read safely. Off until switched on. */
export function reminderSettingsOf(raw: unknown): ReminderSettings {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return {
    enabled: r.enabled === true, before_days: whole(r.before_days, 30, 2), on_due: r.on_due !== false, repeat_days: whole(r.repeat_days, 60, 7),
    no_date_days: whole(r.no_date_days, 365, 30), min_balance: whole(r.min_balance, 1e9, 500),
  };
}

const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, n: number) => new Date(at(day) + n * 86_400_000).toISOString().slice(0, 10);

/** Is today one of the days to remind about something due on `due`? */
export function remindsToday(s: ReminderSettings, due: string, today: string): boolean {
  const late = Math.round((at(today) - at(due)) / 86_400_000);
  if (late < 0) return s.before_days > 0 && late === -s.before_days;
  if (late === 0) return s.on_due;
  return s.repeat_days > 0 && late <= MAX_LATE_DAYS && late % s.repeat_days === 0;
}

export interface ReminderLogRow { id: string; name: string; amount: number; day: string; status: "sending" | "sent" | "failed"; error: string | null }
export interface ReminderState { settings: ReminderSettings; credits: number; /** The platform's WhatsApp sender is set up. */ available: boolean; recent: ReminderLogRow[] }
export interface RemindersApi {
  load: () => Promise<ReminderState>;
  save: (s: ReminderSettings) => Promise<{ ok: true } | { ok: false; error: string }>;
}
