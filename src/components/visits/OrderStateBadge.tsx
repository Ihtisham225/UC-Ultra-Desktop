import { Badge } from "@/components/ui/badge";
import { ORDER_STATE_LABEL, type OrderState } from "@/lib/visits";

const VARIANT: Record<OrderState, "default" | "secondary" | "outline"> = {
  nothing: "outline", not_billed: "secondary", part: "secondary", billed: "default", closed: "outline", cancelled: "outline",
};

/** Where an order stands with the counters. ⚠️ COPIED verbatim to the desktop. */
export function OrderStateBadge({ state }: { state: OrderState }) {
  return <Badge variant={VARIANT[state]} className={state === "cancelled" ? "text-muted-foreground line-through" : undefined}>{ORDER_STATE_LABEL[state]}</Badge>;
}
