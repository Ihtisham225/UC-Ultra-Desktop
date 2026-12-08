/**
 * The subscription data both apps hand each other (docs/zapzetta-link.md →
 * "Phase 3c slice D"). Pure types — COPIED verbatim to Zapzetta and the
 * desktop; change all three together.
 */

export type SubStatusName = "trial" | "active" | "cancelled" | "paused" | "expired";

export type AccountSubscription = {
  id: string;
  plan: {
    id: string;
    code: string;
    name: string;
    monthly_price: number;
    yearly_price: number;
    currency: string;
    features: string[];
    limits: Record<string, number | null>;
  };
  pending_plan: { id: string; name: string } | null;
  status: SubStatusName;
  period: "monthly" | "yearly" | null;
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

export type SubscriptionAccount = {
  product: "ucultra" | "zapzetta";
  /** shop_id for UC Ultra, vendor_id for Zapzetta. */
  owner_id: string;
  name: string;
  /** The store's web address, for a Zapzetta store. */
  address: string | null;
  subscription: AccountSubscription;
  usage: Record<string, number>;
  limits: { key: string; label: string; unit: string }[];
  payments: PaymentRow[];
  requests: RequestRow[];
  can_pause: { ok: boolean; reason: string | null };
  pause_days_used: number;
  plans: PublicPlan[];
  pay_to: { account_number: string | null; account_title: string | null; whatsapp: string | null };
};

export type BillingOp =
  | { op: "request_payment"; plan_id: string; period: "monthly" | "yearly"; note?: string }
  | { op: "withdraw"; request_id: string }
  | { op: "refund"; payment_id: string; reason?: string }
  | { op: "pause"; days: number }
  | { op: "resume" }
  | { op: "cancel" }
  | { op: "undo_cancel" }
  | { op: "downgrade"; plan_id: string | null };

export type OpResult =
  | { ok: true; request_id?: string; amount_due?: number; kind?: string }
  | { ok: false; error: string };

/**
 * How the other app's row reads on a page: loaded, failed, not shown until
 * this person confirms their email, or not shown because this email isn't an
 * owner on the other app (the other app answered 403).
 */
export type RemoteAccount =
  | { state: "ok"; account: SubscriptionAccount }
  | { state: "unreachable"; error: string }
  | { state: "unconfirmed" }
  | { state: "not_owner" };

export const PRODUCT_LABEL: Record<SubscriptionAccount["product"], string> = {
  ucultra: "UC Ultra",
  zapzetta: "Zapzetta online store",
};
