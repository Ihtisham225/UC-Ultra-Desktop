import { rpc } from "@/lib/apiClient";
import type { BillingPage } from "@/lib/billingTypes";

/**
 * The web's billing actions over /api/desktop/rpc (variadic: each argument
 * is passed on its own). Results are typed loosely — this app compiles with
 * strict: false, where an ok/error union doesn't narrow.
 */
type Loose = { ok: boolean; error?: string };

export const getBillingPageAction = () => rpc<BillingPage>("getBillingPageAction");
export const requestPaymentAction = (input: { shop_id: string; plan_id: string; period: "monthly" | "yearly"; note?: string }) =>
  rpc<Loose & { request_id?: string; amount_due?: number; kind?: string }>("requestPaymentAction", input);
export const withdrawRequestAction = (requestId: string) => rpc<Loose>("withdrawRequestAction", requestId);
export const requestRefundAction = (paymentId: string, reason?: string) => rpc<Loose>("requestRefundAction", paymentId, reason);
export const pauseSubscriptionAction = (shopId: string, days: number) => rpc<Loose>("pauseSubscriptionAction", shopId, days);
export const resumeSubscriptionAction = (shopId: string) => rpc<Loose>("resumeSubscriptionAction", shopId);
export const cancelSubscriptionAction = (shopId: string, undo = false) => rpc<Loose>("cancelSubscriptionAction", shopId, undo);
export const scheduleDowngradeAction = (shopId: string, planId: string | null) => rpc<Loose>("scheduleDowngradeAction", shopId, planId);
