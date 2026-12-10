import { rpc } from "@/lib/apiClient";
import { BroadcastScreen, type BroadcastApi } from "@/components/admin/BroadcastScreen";
import type { BroadcastDto, BroadcastInput, BroadcastResult } from "@/lib/broadcast";

type UserRow = { user_id: string; email: string; display_name: string | null; is_blocked: boolean; shops?: { name: string }[] };

/** Admin → Notifications: the web's screen, over RPC (server-side only — no offline store). */
const api: BroadcastApi = {
  send: (input: BroadcastInput) => rpc<BroadcastResult>("sendBroadcastAction", input),
  list: () => rpc<BroadcastDto[]>("listBroadcastsAction"),
  people: async () =>
    (await rpc<UserRow[]>("adminListUsersAction"))
      .filter((u) => !u.is_blocked)
      .map((u) => ({ id: u.user_id, name: u.display_name ?? "", email: u.email, stores: (u.shops ?? []).map((s) => s.name).join(", ") })),
  shops: async () => (await rpc<{ shop_id: string; name: string }[]>("adminListShopsAction")).map((s) => ({ id: s.shop_id, name: s.name })),
};

export default function AdminNotifications() {
  return <BroadcastScreen api={api} />;
}
