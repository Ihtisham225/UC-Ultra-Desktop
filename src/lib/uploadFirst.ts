/**
 * Screens that live on the server but count what this till has done (a drawer,
 * a shelf, a customer's balance) must not ask before the till's own bills are
 * up there. Bounded: a weak line never holds the counter.
 */
import { withinDeadline } from "@/lib/connectivity";
import { getAllQueued } from "@/lib/localDb";
import { pushNow } from "@/lib/syncEngine";

export async function uploadFirst(ms = 8000): Promise<void> {
  await withinDeadline(pushNow().catch(() => {}), ms);
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * Rows of these tables still waiting here. One that has been stuck for over a
 * day is left out: it is refused by the server for its own reason, and must not
 * stop the shop closing its till every night.
 */
export function waitingIn(queue: { table: string; queuedAt?: number }[], tables: string[], now = Date.now()): number {
  return queue.filter((q) => tables.includes(q.table) && (q.queuedAt === undefined || now - q.queuedAt < DAY)).length;
}

/** Null when everything is up; else what to tell the counter. */
export async function notUploaded(tables: string[]): Promise<string | null> {
  await uploadFirst();
  const n = waitingIn(await getAllQueued(), tables);
  return n ? "Some entries from this till haven't uploaded yet, so the figures would be wrong. Check the connection and try again." : null;
}
