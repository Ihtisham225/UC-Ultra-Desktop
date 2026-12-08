/**
 * The time a terminal may trust for its plan, and whether that plan is still
 * live.
 *
 * A till runs offline, so it decides for itself whether the branch's plan has
 * run out — and the PC's clock is the shopkeeper's to change. So the terminal
 * remembers the newest time the server has told it (every response that
 * carries `server_time`) and the newest time it has seen itself, and never
 * believes a clock earlier than those. Winding the clock back therefore stops
 * time at best; winding it back further than CLOCK_TAMPER_MS locks the paid
 * screens until the server is reached again, which resets everything.
 *
 * Offline, a plan keeps working OFFLINE_GRACE_DAYS past its end so a shop that
 * renewed while its internet was down isn't locked out at the counter. Online,
 * the server's own answer (is_pro) decides and the grace doesn't apply: an
 * expired branch reads is_pro = false.
 */

const KEY = "ucu.trustedClock";
export const OFFLINE_GRACE_DAYS = 3;
const DAY_MS = 86_400_000;
/** A clock this far behind the newest trusted time was moved back on purpose (or is badly wrong). */
export const CLOCK_TAMPER_MS = 2 * DAY_MS;

type Stored = { latest: number };

export interface ClockStore {
  get(): Stored | null;
  set(v: Stored): void;
}

const localStore: ClockStore = {
  get() {
    try {
      const raw = localStorage.getItem(KEY);
      const v = raw ? JSON.parse(raw) : null;
      return v && typeof v.latest === "number" && Number.isFinite(v.latest) ? v : null;
    } catch {
      return null;
    }
  },
  set(v) {
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* storage full — nothing to do */ }
  },
};

/** The server said it is `iso`. Authoritative: replaces whatever was remembered, even a later (fast-clock) time. */
export function noteServerTime(iso: unknown, store: ClockStore = localStore): void {
  if (typeof iso !== "string") return;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return;
  store.set({ latest: t });
}

export type TrustedTime = { now: number; tampered: boolean };

/** The time to judge the plan by: never earlier than anything trusted already. */
export function trustedTime(local = Date.now(), store: ClockStore = localStore): TrustedTime {
  const latest = store.get()?.latest ?? 0;
  if (local < latest - CLOCK_TAMPER_MS) return { now: latest, tampered: true };
  if (local > latest) {
    // Remember it, at most once a minute, so a later wind-back is noticed.
    if (local - latest > 60_000) store.set({ latest: local });
    return { now: local, tampered: false };
  }
  return { now: latest, tampered: false };
}

export type PlanAccess = { active: boolean; proUntil: Date | null; daysLeft: number; inGrace: boolean; tampered: boolean };

/** May this branch use the paid screens right now? */
export function planAccess(
  shop: { is_pro?: boolean; pro_until?: string | null } | null | undefined,
  t: TrustedTime = trustedTime(),
): PlanAccess {
  const proUntil = shop?.pro_until ? new Date(shop.pro_until) : null;
  const end = proUntil?.getTime() ?? null;
  const daysLeft = end === null ? 0 : Math.max(0, Math.ceil((end - t.now) / DAY_MS));
  if (!shop?.is_pro || t.tampered) return { active: false, proUntil, daysLeft, inGrace: false, tampered: t.tampered };
  if (end === null || end > t.now) return { active: true, proUntil, daysLeft, inGrace: false, tampered: false };
  const inGrace = t.now < end + OFFLINE_GRACE_DAYS * DAY_MS;
  return { active: inGrace, proUntil, daysLeft: 0, inGrace, tampered: false };
}
