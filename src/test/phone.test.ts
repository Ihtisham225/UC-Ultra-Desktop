import { afterEach, describe, expect, it } from "vitest";
import { localPhone, phoneProblem, phoneQuery, searchText, setPhoneCountry, waDigits } from "@/lib/phone";

afterEach(() => setPhoneCountry("PKR"));

describe("localPhone: how a number is saved", () => {
  it("turns every +92 spelling of a mobile into 03…", () => {
    for (const s of ["+923458928391", "+92 345 8928391", "00923458928391", "923458928391", "+92-345-8928391", "+92 (0)345 8928391", " +923458928391 "])
      expect(localPhone(s)).toBe("03458928391");
  });
  it("leaves everything else exactly as typed", () => {
    for (const s of ["03458928391", "0345-8928391", "+971501234567", "+92 91 5271234", "+92345892839", "+923458928391 / 03001234567", "+923458928391 Ali", "", "12345"])
      expect(localPhone(s)).toBe(s);
  });
});

describe("phoneProblem: a warning while typing", () => {
  it("counts the digits of a Pakistani mobile", () => {
    expect(phoneProblem("0345892839", "92")).toBe("This number is 1 digit short.");
    expect(phoneProblem("+92345892839", "92")).toBe("This number is 1 digit short.");
    expect(phoneProblem("034589283911", "92")).toBe("This number has 1 digit too many.");
    expect(phoneProblem("0345 8928391", "92")).toBeNull();
  });
  it("says nothing about landlines, foreign numbers, two numbers, or another country's 03", () => {
    for (const s of ["0915271234", "+971501234567", "0345892839103001234567", "0300 1234567 / 0345", "ask Ali", "", null]) expect(phoneProblem(s, "92")).toBeNull();
    expect(phoneProblem("037654321", "971")).toBeNull();
  });
});

describe("waDigits: what WhatsApp is given", () => {
  it("adds the shop's own country", () => {
    expect(waDigits("0345 8928391", "92")).toBe("923458928391");
    expect(waDigits("3458928391", "92")).toBe("923458928391");
    expect(waDigits("0501234567", "971")).toBe("971501234567");
    expect(waDigits("51234567", "965")).toBe("96551234567");
  });
  it("reads a Pakistani mobile the same in any shop, and keeps a code that was typed", () => {
    expect(waDigits("03458928391", "971")).toBe("923458928391");
    expect(waDigits("+971501234567", "92")).toBe("971501234567");
    expect(waDigits("971501234567", "92")).toBe("971501234567");
  });
  it("refuses what can't be a number", () => {
    for (const s of ["0345892839", "123", "", null]) expect(waDigits(s, "92")).toBe("");
    expect(waDigits("0151234567", null)).toBe("");
  });
  it("follows the open shop", () => {
    setPhoneCountry("AED");
    expect(waDigits("0501234567")).toBe("971501234567");
  });
});

describe("searching", () => {
  it("finds a saved 03… number typed with its code, even half typed", () => {
    expect(phoneQuery("+92345")).toBe("0345");
    expect(phoneQuery("0092 345 89")).toBe("034589");
    expect(phoneQuery("923458928391")).toBe("03458928391");
  });
  it("leaves names and bill numbers alone", () => {
    for (const s of ["INV-12", "923", "92345", "#1001", "Ali"]) expect(phoneQuery(s)).toBe(s);
    expect(searchText(" ALI ")).toBe("ali");
  });
});
