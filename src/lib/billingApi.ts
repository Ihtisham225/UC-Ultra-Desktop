import { rpc } from "@/lib/apiClient";
import type { BillingPage } from "@/lib/billingTypes";
import type { BillingOp, OpResult, RemoteAccount } from "@/lib/billing-account-types";

/** The web's billing actions over /api/desktop/rpc (variadic: each argument is passed on its own). */

export const getBillingPageAction = () => rpc<BillingPage>("getBillingPageAction");
/** Each linked branch's online-store subscription, read live from Zapzetta. */
export const getOnlineAccountsAction = () => rpc<Record<string, RemoteAccount>>("getOnlineAccountsAction");
/** A change to the branch's UC Ultra plan. */
export const billingOpAction = (shopId: string, op: BillingOp) => rpc<OpResult>("billingOpAction", shopId, op);
/** A change to the branch's online store plan — sent on to Zapzetta. */
export const onlineBillingAction = (shopId: string, op: BillingOp) => rpc<OpResult>("onlineBillingAction", shopId, op);
