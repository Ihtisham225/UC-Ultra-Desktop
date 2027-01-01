import { describe, expect, it } from "vitest";
import { dialCodeFor, emailKeyOf, phoneKeyOf, shareMessage, typedPhoneKeys } from "@/lib/people-login";

describe("the phone number a person signs in with", () => {
  it("reads every way of writing one number as the same person", () => {
    for (const n of ["0300-1234567", "+92 300 1234567", "00923001234567", "923001234567", "3001234567"]) {
      expect(phoneKeyOf(n, "92")).toBe("923001234567");
    }
  });
  it("keeps the same local digits in two countries apart", () => {
    expect(phoneKeyOf("51234567", dialCodeFor("KWD"))).toBe("96551234567");
    expect(phoneKeyOf("51234567", dialCodeFor("BHD"))).toBe("97351234567");
  });
  it("refuses what can't be one full number", () => {
    for (const n of ["", "12345", "0300-1234567 / 0311-7654321", null]) expect(phoneKeyOf(n, "92")).toBe("");
    expect(phoneKeyOf("51234567", dialCodeFor("EUR"))).toBe("");
  });
  it("finds the person from what they type", () => {
    expect(typedPhoneKeys("0300 1234567")).toEqual(["923001234567"]);
    expect(typedPhoneKeys("51234567")).toContain("96551234567");
  });
  it("reads an email in any case", () => expect(emailKeyOf(" Ali@Mail.com ")).toBe("ali@mail.com"));
});

describe("the message a store sends", () => {
  const m = { name: "Ahmad", store: "Niaz Oil", patient: false, link: "https://x/add-store/t", signIn: "+923001234567" };
  it("carries the password only when there is a new one", () => {
    expect(shareMessage({ ...m, password: "abc234" })).toContain("Password: abc234");
    expect(shareMessage({ ...m, password: null })).not.toContain("Password:");
    expect(shareMessage({ ...m, password: null, ownStore: true })).toContain("with Google, Apple or your password");
  });
  // App Store 3.1.1: these people use the phone app.
  it("never mentions a plan or a price", () => {
    for (const password of ["abc234", null]) expect(shareMessage({ ...m, password })).not.toMatch(/plan|price|subscri|trial|upgrade/i);
  });
});
