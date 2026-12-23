import { useShop } from "@/contexts/ShopContext";
import { isHospital } from "@/lib/hospital";
import HospitalPatients from "./HospitalPatients";
import Patients from "./Patients";

/**
 * A lab shop's patients are entered at the counter beside a sale, so that page
 * is offline-first over the synced `patients` table. A hospital's register is a
 * different book — MR number, guardian, doctor, area, the procedure they came
 * in for — and its numbers are issued on the server, so it runs over RPC.
 */
export default function PatientsRouter() {
  const { currentShop } = useShop();
  return isHospital(currentShop) ? <HospitalPatients /> : <Patients />;
}
