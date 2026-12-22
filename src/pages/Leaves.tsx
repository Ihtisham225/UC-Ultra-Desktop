import { LeavesScreen } from "@/components/LeavesScreen";
import { rpc } from "@/lib/apiClient";
import type { LeavesApi } from "@/lib/leaves";

/**
 * Leaves (Settings → Attendance). Server-side over RPC: a request is reviewed
 * by somebody else, so it has to reach the server to mean anything.
 */
const api: LeavesApi = {
  listTypes: (includeArchived) => rpc("listLeaveTypesAction", includeArchived),
  saveType: (input) => rpc("saveLeaveTypeAction", input),
  setTypeArchived: (id, archived) => rpc("setLeaveTypeArchivedAction", id, archived),
  removeType: (id) => rpc("deleteLeaveTypeAction", id),
  seedTypes: () => rpc("seedLeaveTypesAction"),
  list: (filters) => rpc("listLeavesAction", filters),
  mine: () => rpc("myLeavesAction"),
  save: (input) => rpc("saveLeaveAction", input),
  review: (id, status, notes) => rpc("reviewLeaveAction", id, status, notes),
  remove: (id) => rpc("deleteLeaveAction", id),
  balances: (year) => rpc("leaveBalancesAction", year),
  staff: () => rpc("listLeaveStaffAction"),
};

export default function Leaves() {
  return <LeavesScreen api={api} />;
}
