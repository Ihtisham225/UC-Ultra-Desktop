/**
 * Is the line good enough to wait on?
 *
 * ⚠️ `navigator.onLine` only says a network cable / Wi-Fi is connected. On a
 * weak line (NIAZ OIL TRADING COMPANY SWAT) it stays `true` while every request
 * takes minutes, and a till that waited on the server after each bill took 15
 * minutes to finish one. So a request that times out or fails at the network
 * level marks the line WEAK for a while: screens then save locally and let the
 * background sync upload, exactly as they do with no connection at all. Any
 * request that succeeds clears it straight away.
 *
 * Pure apart from the module state, so the rules can be pinned by a test.
 */

/** How long one network failure keeps the line marked weak. */
export const WEAK_FOR_MS = 2 * 60_000

let weakUntil = 0
const listeners = new Set<(weak: boolean) => void>()

function emit(weak: boolean) {
  for (const fn of listeners) {
    try { fn(weak) } catch { /* a listener must never break the caller */ }
  }
}

/** A request timed out or never reached the server. */
export function noteNetworkFailure(now = Date.now()): void {
  const was = isWeak(now)
  weakUntil = now + WEAK_FOR_MS
  if (!was) emit(true)
}

/** A request came back (any HTTP status — the server answered). */
export function noteNetworkSuccess(): void {
  const was = weakUntil > 0
  weakUntil = 0
  if (was) emit(false)
}

export function isWeak(now = Date.now()): boolean {
  return weakUntil > now
}

/**
 * Worth making the user wait on the server right now? False when offline OR
 * when the line has just proved too slow. Background sync ignores this and
 * keeps trying — that is how the line is found to be good again.
 */
export function isOnline(now = Date.now()): boolean {
  const online = typeof navigator === "undefined" ? true : navigator.onLine
  return online && !isWeak(now)
}

/** Subscribe to weak/OK changes. Returns the unsubscribe function. */
export function onConnectionChange(fn: (weak: boolean) => void): () => void {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** An error that means "the server could not be reached in time". */
export class NetworkError extends Error {
  constructor(message = "Can't reach the server — the connection is too slow or down.") {
    super(message)
    this.name = "NetworkError"
  }
}

/**
 * Wait for `p` at most `ms`. The work itself is NOT cancelled — a sync keeps
 * going in the background — the caller simply stops waiting on it.
 */
export async function withinDeadline<T>(
  p: Promise<T>,
  ms: number,
): Promise<{ done: true; value: T } | { done: false }> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<{ done: false }>((resolve) => {
    timer = setTimeout(() => resolve({ done: false }), ms)
  })
  try {
    return await Promise.race([p.then((value) => ({ done: true as const, value })), timeout])
  } finally {
    if (timer) clearTimeout(timer)
  }
}
