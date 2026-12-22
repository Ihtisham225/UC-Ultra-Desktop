import { Link } from "react-router-dom";
import { InventoryHealthScreen } from "@/components/InventoryHealthScreen";
import { rpc } from "@/lib/apiClient";
import type { InventoryHealthApi } from "@/lib/inventory-health";

/**
 * Inventory Health (shops that keep lots). Read-only and server-side: the lot
 * ledger is not synced to the till, and the whole point of the screen is to
 * compare it against the shelf.
 */
const api: InventoryHealthApi = {
  load: (deadDays) => rpc("loadInventoryHealthAction", deadDays),
};

export default function InventoryHealth() {
  // react-router's Link takes `to`; the screen hands it an app route.
  return <InventoryHealthScreen api={api} Link={({ href, ...rest }) => <Link to={href} {...rest} />} />;
}
