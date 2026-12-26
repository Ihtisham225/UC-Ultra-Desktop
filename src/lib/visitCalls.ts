import { rpc } from "@/lib/apiClient";
import { withinDeadline } from "@/lib/connectivity";
import { pushNow } from "@/lib/syncEngine";
import type { StartVisitInput, StartVisitResult, UnbilledOrderDto } from "@/lib/visits";

/**
 * Start a consultation. A patient just added at this till may still be in its
 * queue, so the queue goes up first or the server wouldn't know them.
 */
export async function startVisit(input: StartVisitInput): Promise<StartVisitResult> {
  await withinDeadline(pushNow(), 8_000).catch(() => undefined);
  return rpc<StartVisitResult>("startVisitAction", input);
}

/** ⚠️ Module level, so its identity is stable: the Sales note reloads when it changes. */
export const listUnbilledOrders = (from: string | null, to: string | null) =>
  rpc<UnbilledOrderDto[]>("listUnbilledOrdersAction", from, to);
