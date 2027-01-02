/**
 * Phone numbers the way people write them: 0345 1234567, no country code.
 *
 * Nobody at a counter types +92, so nobody is asked to. A Pakistani mobile is
 * SAVED as 03… however it was typed (`localPhone`), and the country code is put
 * back only where a number leaves the app (`waDigits`), from the country of the
 * shop's currency. Any other number is kept exactly as it was typed.
 *
 * PURE and COPIED VERBATIM to the desktop and the phone app (pinned by the
 * desktop's `src/test/phone.test.ts`). The shop's country is MODULE STATE set by
 * ShopProvider, like the date format; server code passes it explicitly.
 */
import { dialCodeFor } from "@/lib/people-login";

let country: string | null = "92";
/** The open shop's country, by its currency. No shop open = Pakistan. */
export function setPhoneCountry(currency: string | null | undefined) {
  country = currency ? dialCodeFor(currency) : "92";
}
export const phoneCountry = () => country;

const PLAIN = /^[+\d\s().-]+$/;
const digitsOf = (s: string) => s.replace(/\D/g, "");

/**
 * A Pakistani mobile written with its country code, as 03…; anything else
 * (landlines, foreign numbers, two numbers in one box, words) untouched.
 */
export function localPhone(raw: string): string {
  const text = raw.trim();
  if (!PLAIN.test(text)) return raw;
  const m = /^(?:00)?92(?:0)?(3\d{9})$/.exec(digitsOf(text));
  return m ? `0${m[1]}` : raw;
}

/**
 * What looks wrong with a number, in the counter's words, or null. Only a
 * Pakistani mobile's length is known for sure; everything else passes. It is a
 * warning: a shop may still save it.
 */
export function phoneProblem(raw: string | null | undefined, dial: string | null = country): string | null {
  const text = (raw ?? "").trim();
  if (!text || !PLAIN.test(text)) return null;
  const d = digitsOf(text);
  // 03… is a landline in some other countries, so it is judged only in Pakistan.
  const coded = /^(?:00)?92(?=3)/.exec(d);
  const mobile = coded && (text.startsWith("+") || d.startsWith("00") || dial === "92") ? `0${d.slice(coded[0].length)}`
    : dial === "92" && d.startsWith("03") ? d : null;
  // Twice the length is two numbers in one box, not a slip of the finger.
  if (!mobile || mobile.length === 11 || mobile.length >= 20) return null;
  const off = Math.abs(11 - mobile.length), digits = `${off} digit${off === 1 ? "" : "s"}`;
  return mobile.length < 11 ? `This number is ${digits} short.` : `This number has ${digits} too many.`;
}

/**
 * The digits WhatsApp wants (country code first, no +), "" when the number
 * can't be one. A Pakistani mobile reads the same whatever the shop's country.
 */
export function waDigits(raw: string | null | undefined, dial: string | null = country): string {
  const text = (raw ?? "").trim(), d = digitsOf(text);
  const to = text.startsWith("+") ? d
    : d.startsWith("00") ? d.slice(2)
    : /^03\d{9}$/.test(d) ? `92${d.slice(1)}`
    : d.startsWith("0") ? (dial ? dial + d.slice(1) : "")
    : dial && d.startsWith(dial) && d.length >= dial.length + 8 ? d
    : d.length >= 11 || !dial ? d
    : d.length >= 7 ? dial + d : "";
  if (to.length < 10 || to.length > 15) return "";
  return to.startsWith("923") && to.length !== 12 ? "" : to;
}

/**
 * What was typed into a search box, with a number typed as +92 turned into the
 * 03… it is saved as, even half typed. Bare 92… counts only once it is nearly a
 * whole number, or it may be a bill number. Everything else is as typed.
 */
export function phoneQuery(typed: string): string {
  const s = typed.trim();
  if (!PLAIN.test(s)) return s;
  const d = digitsOf(s);
  if (/^(?:\+|00)92/.test(s.replace(/[\s().-]/g, ""))) return `0${d.replace(/^(?:00)?92/, "").replace(/^0/, "")}`;
  return /^923\d{7,9}$/.test(d) ? `0${d.slice(2)}` : s;
}
/** The same, lower case, for lists filtered on the screen. */
export const searchText = (typed: string) => phoneQuery(typed).toLowerCase();
