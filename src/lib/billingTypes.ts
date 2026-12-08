/**
 * Shapes the web's billing actions return (src/app/(app)/billing/actions.ts
 * there), reached here over /api/desktop/rpc. Keep in step with the web.
 * The per-subscription shape lives in billing-account-types (COPIED verbatim).
 */
import type { PublicPlan, SubscriptionAccount } from "@/lib/billing-account-types";

export type { PaymentRow, PublicPlan, RequestRow } from "@/lib/billing-account-types";

export type BranchBilling = SubscriptionAccount & {
  shop_id: string;
  shop_name: string;
  online_store: { status: string; slug: string | null; addon_until: string | null; linked: boolean } | null;
};

export type BillingPage = {
  branches: BranchBilling[];
  plans: PublicPlan[];
  limits: { key: string; label: string; unit: string }[];
  current_shop_id: string | null;
};
