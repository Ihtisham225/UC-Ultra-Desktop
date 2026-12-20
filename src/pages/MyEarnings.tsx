import { useNavigate } from "react-router-dom";
import { useShop } from "@/contexts/ShopContext";
import { MyEarningsScreen } from "@/components/payroll/MyEarningsScreen";

/** The signed-in person's own wage, commission and payslips. Server-side, so it needs a connection. */
export default function MyEarnings() {
  const { currentShop } = useShop();
  const navigate = useNavigate();
  return <MyEarningsScreen currency={currentShop?.currency ?? "PKR"} onOpenPayslip={(id) => navigate(`/my-earnings/${id}`)} />;
}
