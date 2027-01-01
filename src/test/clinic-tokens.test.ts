import { describe, expect, it } from "vitest";
import { clinicFor, clinicSettingsOf, tokensOn } from "@/lib/clinic-settings";
import { newPatientFrom, rowsInTurn, type TokenRowDto } from "@/lib/tokens";
import { hospitalHasTill, offTillReason } from "@/lib/hospital-services";

const hospital = (extra: object = {}) => ({ store_type: "hospital", hospital_services: null, clinic_settings: null, ...extra }) as never;
const clinic = (settings: object) => hospital({ hospital_services: { pharmacy: true, consultations: true }, clinic_settings: settings });
const row = (number: number, extra: Partial<TokenRowDto> = {}) =>
  ({ id: String(number), number, urgent: false, skipped: false, state: "waiting", arrived_at: "", ...extra }) as TokenRowDto;

describe("clinic settings", () => {
  it("changes nothing for a hospital that never chose", () => {
    expect(tokensOn(hospital())).toBe(false);
    expect(hospitalHasTill(hospital())).toBe(false);
    const c = clinicFor(hospital());
    expect([c.own_patients_only, c.portal]).toEqual([false, false]);
  });
  it("needs consultations on before tokens count", () => {
    expect(tokensOn(clinic({ tokens: true }))).toBe(true);
    expect(tokensOn(hospital({ hospital_services: { pharmacy: true }, clinic_settings: { tokens: true } }))).toBe(false);
  });
  it("survives rubbish in the column", () => {
    for (const bad of [null, "x", 3, [], { tokens: "yes" }]) expect(clinicSettingsOf(bad).tokens).toBe(false);
  });
});

describe("the order people go in", () => {
  it("goes by number, urgent first", () => {
    expect(rowsInTurn([row(3), row(1), row(2, { urgent: true })]).map((r) => r.number)).toEqual([2, 1, 3]);
  });
  it("puts results back from the lab ahead of new patients, and people who were not there last", () => {
    const out = rowsInTurn([row(4), row(1, { state: "ready" as never }), row(2, { skipped: true })]).map((r) => r.number);
    expect(out).toEqual([1, 4, 2]);
  });
});

describe("why a hospital's product isn't at the till", () => {
  const shop = clinic({});
  it("says so when it isn't sold there, and nothing when it is", () => {
    expect(offTillReason(shop, { is_sellable: false } as never)).toBeTruthy();
    expect(offTillReason(shop, { is_sellable: true } as never)).toBeNull();
  });
  it("says nothing in other stores", () => {
    expect(offTillReason({ store_type: "pharmacy" } as never, { is_sellable: false } as never)).toBeNull();
  });
});

describe("registering a patient from the token desk", () => {
  it("puts what was searched for in the box it belongs to", () => {
    expect(newPatientFrom(" Gul Khan ")).toMatchObject({ name: "Gul Khan", phone: "" });
    expect(newPatientFrom("0300 1234567")).toMatchObject({ name: "", phone: "0300 1234567" });
    expect(newPatientFrom("")).toMatchObject({ name: "", phone: "" });
  });
});
