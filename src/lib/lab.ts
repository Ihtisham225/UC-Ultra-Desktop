import { servicesFor } from "./hospital-services";

/**
 * Whether this store runs a lab: a pharmacy with lab tests switched on, or a
 * hospital with its Lab service on (lib/hospital-services).
 *
 * ⚠️ The `lab_tests_enabled` flag alone is not enough to gate on: a shop that
 * turns lab tests on and later switches its store type away from pharmacy keeps
 * the stale flag, and would otherwise go on showing Lab, Results, Patients and
 * the POS Lab tab forever. A hospital never reads that flag, for the same
 * reason. Always ask this rather than reading either directly.
 */
export function isLabEnabled(
  shop?: { store_type?: string | null; lab_tests_enabled?: boolean | null; hospital_services?: unknown } | null,
): boolean {
  if (shop?.store_type === "pharmacy") return !!shop.lab_tests_enabled;
  return !!servicesFor(shop)?.lab;
}
