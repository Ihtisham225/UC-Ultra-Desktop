import { toast } from "sonner";
import { useNavigate, useParams } from "react-router-dom";
import { useShop } from "@/contexts/ShopContext";
import { PayslipScreen } from "@/components/payroll/PayslipScreen";
import { payrollApi } from "@/components/payroll/payroll-api";
import { printCurrentPageA4 } from "@/lib/printA4";

/** One of the signed-in person's own payslips. */
export default function MyPayslip() {
  const { id = "" } = useParams();
  const { currentShop } = useShop();
  const navigate = useNavigate();
  return (
    <PayslipScreen
      id={id}
      shopName={currentShop?.name ?? ""}
      currency={currentShop?.currency ?? "PKR"}
      role={null}
      canManage={false}
      load={payrollApi.myPayslip}
      backLabel="Back to my earnings"
      onBack={() => navigate("/my-earnings")}
      onPrint={() =>
        void printCurrentPageA4("payslip").catch((e) => toast.error(e instanceof Error ? e.message : "Could not open the PDF."))
      }
    />
  );
}
