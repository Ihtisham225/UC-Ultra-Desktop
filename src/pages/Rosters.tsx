import { RostersScreen } from "@/components/RostersScreen";
import { rpc } from "@/lib/apiClient";
import type { RostersApi } from "@/lib/rosters";

/**
 * Rosters (Settings → Attendance). Server-side over RPC with no offline store:
 * a roster is read by a manager at a desk, and the register it feeds is the
 * server's own record.
 */
const api: RostersApi = {
  week: (from) => rpc("rosterWeekAction", from),
  save: (input) => rpc("saveRosterAction", input),
  bulk: (input) => rpc("bulkRosterAction", input),
  remove: (id) => rpc("deleteRosterAction", id),
};

export default function Rosters() {
  return <RostersScreen api={api} />;
}
