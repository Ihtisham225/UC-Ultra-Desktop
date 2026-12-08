/**
 * Shapes the web's billing actions return (src/app/(app)/billing/actions.ts
 * there), reached here over /api/desktop/rpc. Keep in step with the web.
 */
import type { BillingPeriod, PlanShape, SubStatus } from "@/lib/billing-rules";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };
export type { Result };

export type SubscriptionView = {
  id: string;
  shop_id: string;
  plan: { id: string; code: string; name: string; monthly_price: number; yearly_price: number; currency: string } & PlanShape;
  pending_plan: { id: string; name: string } | null;
  status: SubStatus;
  stored_status: string;
  period: BillingPeriod | null;
  price: number | null;
  current_period_start: string | null;
  current_period_end: string | null;
  access_ends_at: string | null;
  cancel_at_period_end: boolean;
  pause_until: string | null;
  paused_days_left: number | null;
  entitled: boolean;
};

export type PaymentRow = {
  id: string;
  kind: string;
  plan_name: string;
  period: string;
  amount: number;
  currency: string;
  method: string;
  reference: string | null;
  period_start: string;
  period_end: string;
  receipt_number: string;
  approved_at: string;
  refunded_at: string | null;
  refund_amount: number | null;
  refundable: boolean;
  refund_blocked_reason: string | null;
};
export type RequestRow = {
  id: string;
  kind: string;
  status: string;
  plan_name: string | null;
  period: string | null;
  amount_due: number | null;
  note: string | null;
  decision_note: string | null;
  created_at: string;
  decided_at: string | null;
};
export type PublicPlan = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  monthly_price: number;
  yearly_price: number;
  currency: string;
  features: string[];
  limits: Record<string, number | null>;
};
export type BranchBilling = {
  shop_id: string;
  shop_name: string;
  subscription: SubscriptionView;
  usage: Record<string, number>;
  payments: PaymentRow[];
  requests: RequestRow[];
  can_pause: { ok: boolean; reason: string | null };
  pause_days_used: number;
  online_store: { status: string; slug: string | null; addon_until: string | null } | null;
};
export type BillingPage = {
  branches: BranchBilling[];
  plans: PublicPlan[];
  limits: { key: string; label: string; unit: string }[];
  current_shop_id: string | null;
};
