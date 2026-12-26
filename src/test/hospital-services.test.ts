import { describe, expect, it } from "vitest";
import {
  HOSPITAL_SETUPS, hospitalHasTill, hospitalServicesOf, hospitalSetup, needsTill, servicesFor, tillKindOf, tillKindsFor,
} from "@/lib/hospital-services";

describe("hospital services", () => {
  it("leaves a hospital from before the switches exactly as it was", () => {
    const s = servicesFor({ store_type: "hospital", hospital_services: null })!;
    expect(s).toEqual({ consultations: false, pharmacy: false, lab: false, procedures: true, admissions: true, admission_records: false, walk_in_procedures: false });
    expect(needsTill(s)).toBe(false);
  });

  it("is nothing at all for any other store type, whatever is stored", () => {
    expect(servicesFor({ store_type: "pharmacy", hospital_services: { pharmacy: true } })).toBeNull();
    expect(hospitalHasTill({ store_type: "oil", hospital_services: { lab: true } })).toBe(false);
    expect(hospitalHasTill(null)).toBe(false);
  });

  it("bills procedures at the till when nobody is admitted, and never without procedures", () => {
    expect(hospitalServicesOf({ admissions: false }).walk_in_procedures).toBe(true);
    expect(hospitalServicesOf({ admissions: true }).walk_in_procedures).toBe(false);
    expect(hospitalServicesOf({ procedures: false, walk_in_procedures: true }).walk_in_procedures).toBe(false);
  });

  it("reads junk as the defaults", () => {
    for (const raw of [undefined, "x", 3, [], { pharmacy: "yes" }]) expect(hospitalServicesOf(raw).pharmacy).toBe(false);
  });

  it("gives every setup a till, stored the way it is read back", () => {
    for (const s of HOSPITAL_SETUPS) {
      expect(needsTill(s.services)).toBe(true);
      expect(hospitalServicesOf(s.services)).toEqual(s.services);
    }
    expect(hospitalSetup("nope")).toBeNull();
  });

  it("shows only the tabs of the services that are on, and always the fees", () => {
    expect(tillKindsFor(hospitalSetup("skin")!.services)).toEqual(["medicine", "procedure", "service"]);
    expect(tillKindsFor(hospitalSetup("diagnostic")!.services)).toEqual(["lab", "service"]);
  });

  it("sorts an item by what it is: a procedure and a test are services too", () => {
    expect(tillKindOf({ is_procedure: true, is_service: true })).toBe("procedure");
    expect(tillKindOf({ is_lab_test: true, is_service: true })).toBe("lab");
    expect(tillKindOf({ is_service: true })).toBe("service");
    expect(tillKindOf({})).toBe("medicine");
  });
});
