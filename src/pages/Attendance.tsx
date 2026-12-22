import { AttendanceScreen } from "@/components/AttendanceScreen";
import { rpc } from "@/lib/apiClient";
import type { AttendanceApi } from "@/lib/attendance";

/**
 * Attendance (Settings → Attendance). Open to every role — staff check
 * THEMSELVES in, so gating it on a manager's permission would lock out the
 * people being registered.
 *
 * ⚠️ Server-side, and deliberately not offline: the shop's clock decides
 * whether somebody is late, and a till with a wrong clock has already put a
 * day's bills on the wrong date once (2026-09-30, 2026-11-07). Checking in
 * needs a line.
 */
const api: AttendanceApi = {
  mine: () => rpc("myAttendanceAction"),
  daySheet: (day) => rpc("attendanceDaySheetAction", day),
  save: (input) => rpc("saveAttendanceAction", input),
  remove: (id) => rpc("deleteAttendanceAction", id),
  checkIn: (opts) => rpc("checkInAction", opts ?? {}),
  checkOut: (opts) => rpc("checkOutAction", opts ?? {}),
};

export default function Attendance() {
  return <AttendanceScreen api={api} />;
}
