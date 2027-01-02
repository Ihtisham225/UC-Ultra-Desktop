/**
 * What a person types to sign in, for showing on screen. A staff login is saved
 * with a made-up address (`sami@staff.ucu.local`); they know it as "sami".
 * COPIED to the desktop and the phone.
 */
const STAFF = "@staff.ucu.local";
export const isStaffAddress = (email: string | null | undefined): boolean => !!email && email.toLowerCase().endsWith(STAFF);
export const signInName = (email: string | null | undefined): string => (isStaffAddress(email) ? email!.slice(0, -STAFF.length) : (email ?? ""));
