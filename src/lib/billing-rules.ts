/**
 * Subscription rules shared by UC Ultra and Zapzetta. PURE (no database, no
 * framework) and COPIED VERBATIM between the two apps, so both decide refunds,
 * pauses and upgrades the same way. Tests live in Zapzetta
 * (src/lib/billing-rules.test.ts) — change both copies together.
 *
 * A subscription belongs to a branch (a UC Ultra shop or a Zapzetta store),
 * never to a person. Money is in whole currency units (rupees), 2 dp.
 */

export const DAY_MS = 86_400_000;

export type SubStatus = "trial" | "active" | "paused" | "cancelled" | "expired";
export type BillingPeriod = "monthly" | "yearly";
export type PaymentKind = "new" | "renewal" | "upgrade";

/** Days a paid period lasts. The same numbers both apps sell. */
export const PERIOD_DAYS: Record<BillingPeriod, number> = { monthly: 30, yearly: 365 };

export const REFUND_WINDOW_DAYS = 7;
export const REFUNDS_PER_YEAR = 1;
export const MAX_PAUSE_DAYS = 30;
export const PAUSE_DAYS_PER_YEAR = 60;

/** Features a plan switches on, and the limits it sets (null = no limit). */
export type PlanShape = {
  features: string[];
  limits: Record<string, number | null>;
};

export type SubscriptionLike = {
  status: SubStatus;
  current_period_end: Date | null;
  cancel_at_period_end: boolean;
  pause_until: Date | null;
  paused_days_left: number | null;
};

/**
 * What the subscription IS at `now`, after the things that happen with time:
 * a trial or a paid period running out, a cancellation reaching its end, a
 * pause reaching its date (it then counts as active again; the stored row is
 * brought up to date by the daily job or the next write).
 */
export function effectiveStatus(sub: SubscriptionLike, now: Date): SubStatus {
  if (sub.status === "paused") {
    if (sub.pause_until && sub.pause_until.getTime() <= now.getTime()) {
      const end = resumedEnd(sub, sub.pause_until);
      return end.getTime() > now.getTime() ? "active" : "expired";
    }
    return "paused";
  }
  if (sub.status === "expired") return "expired";
  const end = sub.current_period_end;
  if (!end || end.getTime() <= now.getTime()) return "expired";
  if (sub.status === "cancelled") return "cancelled"; // still usable until the end
  return sub.status;
}

/** May the branch use paid screens right now? A cancelled one may, until its period ends. */
export function isEntitled(sub: SubscriptionLike | null, now: Date): boolean {
  if (!sub) return false;
  const s = effectiveStatus(sub, now);
  return s === "trial" || s === "active" || s === "cancelled";
}

/** When access ends, as far as it is known now. Paused → the moment it was paused. */
export function accessEndsAt(sub: SubscriptionLike, now: Date): Date | null {
  const s = effectiveStatus(sub, now);
  if (s === "paused" || s === "expired") return null;
  if (sub.status === "paused" && sub.pause_until) return resumedEnd(sub, sub.pause_until);
  return sub.current_period_end;
}

/** The new period end when a pause ends at `at`: the frozen days are added back. */
export function resumedEnd(sub: Pick<SubscriptionLike, "paused_days_left">, at: Date): Date {
  return new Date(at.getTime() + Math.max(0, sub.paused_days_left ?? 0) * DAY_MS);
}

export function daysLeft(end: Date | null, now: Date): number {
  if (!end) return 0;
  return Math.max(0, Math.ceil((end.getTime() - now.getTime()) / DAY_MS));
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * What a renewal or a new subscription covers: starts when the current paid
 * time runs out (so paying early never loses days), or now if it has run out.
 */
export function nextPeriod(currentEnd: Date | null, period: BillingPeriod, now: Date): { start: Date; end: Date } {
  const start = currentEnd && currentEnd.getTime() > now.getTime() ? currentEnd : now;
  return { start, end: new Date(start.getTime() + PERIOD_DAYS[period] * DAY_MS) };
}

/**
 * Upgrading mid-period: the difference in price for the days left, never
 * negative. The period end stays where it is.
 */
export function upgradeCharge(args: {
  fromPrice: number;
  toPrice: number;
  periodDays: number;
  currentEnd: Date | null;
  now: Date;
}): number {
  const left = daysLeft(args.currentEnd, args.now);
  if (left <= 0 || args.periodDays <= 0) return 0;
  const perDay = (args.toPrice - args.fromPrice) / args.periodDays;
  return Math.max(0, round2(perDay * Math.min(left, args.periodDays)));
}

export type PaymentLike = {
  id: string;
  kind: PaymentKind;
  is_first_of_plan: boolean;
  amount: number;
  approved_at: Date;
  refunded_at: Date | null;
};

export type RefundCheck = { ok: true } | { ok: false; reason: string };

/**
 * A refund is for the FIRST payment of a plan, within 7 days of its approval,
 * at most once a year per branch and product. Renewals and upgrades are not
 * refundable. This is what stops "pay, use six days, refund, repeat".
 */
export function refundEligibility(payment: PaymentLike, history: PaymentLike[], now: Date): RefundCheck {
  if (payment.refunded_at) return { ok: false, reason: "This payment was already refunded." };
  if (payment.amount <= 0) return { ok: false, reason: "Nothing was paid for this period." };
  if (payment.kind !== "new" || !payment.is_first_of_plan) {
    return { ok: false, reason: "Only the first payment for a plan can be refunded. Renewals and upgrades can't." };
  }
  const age = now.getTime() - payment.approved_at.getTime();
  if (age > REFUND_WINDOW_DAYS * DAY_MS) {
    return { ok: false, reason: `Refunds are possible for ${REFUND_WINDOW_DAYS} days after the payment was approved.` };
  }
  const yearAgo = now.getTime() - 365 * DAY_MS;
  const recent = history.filter((p) => p.refunded_at && p.refunded_at.getTime() > yearAgo).length;
  if (recent >= REFUNDS_PER_YEAR) return { ok: false, reason: "This branch already had a refund in the last 12 months." };
  return { ok: true };
}

/** Is any approved payment still inside its refund window? (Pausing is not allowed then.) */
export function inRefundWindow(history: PaymentLike[], now: Date): boolean {
  return history.some(
    (p) => !p.refunded_at && p.kind === "new" && p.is_first_of_plan && now.getTime() - p.approved_at.getTime() <= REFUND_WINDOW_DAYS * DAY_MS,
  );
}

export type PauseRecord = { started_at: Date; ended_at: Date | null };

/** Pause days used in the last 12 months (an open pause counts up to now). */
export function pauseDaysUsed(pauses: PauseRecord[], now: Date): number {
  const yearAgo = now.getTime() - 365 * DAY_MS;
  let days = 0;
  for (const p of pauses) {
    const start = Math.max(p.started_at.getTime(), yearAgo);
    const end = (p.ended_at ?? now).getTime();
    if (end > start) days += Math.ceil((end - start) / DAY_MS);
  }
  return days;
}

export type PauseCheck = { ok: true; frozenDays: number; until: Date } | { ok: false; reason: string };

export function pauseCheck(args: {
  sub: SubscriptionLike;
  days: number;
  pauses: PauseRecord[];
  payments: PaymentLike[];
  now: Date;
}): PauseCheck {
  const { sub, days, now } = args;
  if (!Number.isInteger(days) || days < 1) return { ok: false, reason: "Choose how many days to pause." };
  if (days > MAX_PAUSE_DAYS) return { ok: false, reason: `A pause can be at most ${MAX_PAUSE_DAYS} days.` };
  const status = effectiveStatus(sub, now);
  if (status !== "active") return { ok: false, reason: "Only an active paid subscription can be paused." };
  if (sub.cancel_at_period_end) return { ok: false, reason: "This subscription is set to end. Undo the cancellation first." };
  if (inRefundWindow(args.payments, now)) {
    return { ok: false, reason: `Pausing isn't possible in the first ${REFUND_WINDOW_DAYS} days after paying (the refund window).` };
  }
  const used = pauseDaysUsed(args.pauses, now);
  if (used + days > PAUSE_DAYS_PER_YEAR) {
    const left = Math.max(0, PAUSE_DAYS_PER_YEAR - used);
    return { ok: false, reason: left ? `Only ${left} pause days are left this year.` : "No pause days are left this year." };
  }
  const frozenDays = daysLeft(sub.current_period_end, now);
  if (frozenDays <= 0) return { ok: false, reason: "There are no paid days left to pause." };
  return { ok: true, frozenDays, until: new Date(now.getTime() + days * DAY_MS) };
}

/** Would adding `adding` more of a resource stay inside the plan? */
export function limitCheck(
  plan: PlanShape | null,
  resource: string,
  current: number,
  adding = 1,
): { ok: true } | { ok: false; limit: number } {
  const limit = plan?.limits?.[resource];
  if (limit === null || limit === undefined) return { ok: true };
  return current + adding <= limit ? { ok: true } : { ok: false, limit };
}

export function hasFeature(plan: PlanShape | null, feature: string): boolean {
  return !!plan?.features?.includes(feature);
}

/** Read a plan's JSON columns defensively (they are edited by hand in admin). */
export function planShape(features: unknown, limits: unknown): PlanShape {
  const f = Array.isArray(features) ? features.filter((x): x is string => typeof x === "string") : [];
  const l: Record<string, number | null> = {};
  if (limits && typeof limits === "object" && !Array.isArray(limits)) {
    for (const [k, v] of Object.entries(limits as Record<string, unknown>)) {
      if (v === null) l[k] = null;
      else if (typeof v === "number" && Number.isFinite(v) && v >= 0) l[k] = Math.floor(v);
    }
  }
  return { features: f, limits: l };
}

export const STATUS_LABEL: Record<SubStatus, string> = {
  trial: "Free trial",
  active: "Active",
  paused: "Paused",
  cancelled: "Ends at period end",
  expired: "Expired",
};
