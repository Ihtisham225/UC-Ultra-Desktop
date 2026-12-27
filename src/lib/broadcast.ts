/**
 * Admin → Notifications: shared shapes. COPIED VERBATIM to the desktop
 * (src/lib/broadcast.ts) and used by the phone's admin screen.
 */
export type BroadcastChannels = "push" | "email" | "both";
export type BroadcastAudienceKind = "all" | "owners" | "users" | "shops" | "store_type";

export interface BroadcastAudience {
  kind: BroadcastAudienceKind;
  user_ids?: string[];
  shop_ids?: string[];
  store_type?: string;
}

export interface BroadcastInput {
  title: string;
  body: string;
  channels: BroadcastChannels;
  audience: BroadcastAudience;
}

export interface BroadcastDto {
  id: string;
  title: string;
  body: string;
  channels: BroadcastChannels | string;
  audience: unknown;
  recipients: number;
  push_devices: number;
  emails_sent: number;
  emails_failed: number;
  sent_by: string | null;
  created_at: string;
}

export type BroadcastResult =
  | { ok: true; id: string; recipients: number; push_devices: number }
  | { ok: false; error: string };

export const AUDIENCE_LABELS: Record<BroadcastAudienceKind, string> = {
  all: "Everyone",
  owners: "All store owners",
  users: "Chosen people",
  shops: "People of chosen stores",
  store_type: "One store type",
};

export const CHANNEL_LABELS: Record<BroadcastChannels, string> = {
  push: "Phone push",
  email: "Email",
  both: "Push + email",
};

export const BROADCAST_STORE_TYPES = [
  "phone", "computer", "pharmacy", "supermarket", "industry", "wholesale",
  "accessories", "handicraft", "oil", "cafe", "cloth", "other",
];

/** One line saying who a past broadcast went to. */
export function audienceSummary(raw: unknown): string {
  const a = (raw ?? {}) as BroadcastAudience;
  const label = AUDIENCE_LABELS[a.kind] ?? "—";
  if (a.kind === "users") return `${label} (${a.user_ids?.length ?? 0})`;
  if (a.kind === "shops") return `${label} (${a.shop_ids?.length ?? 0})`;
  if (a.kind === "store_type") return `${label}: ${a.store_type ?? ""}`;
  return label;
}
