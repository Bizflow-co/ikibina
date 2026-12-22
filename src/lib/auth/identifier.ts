// Turns what a person types in "Phone number or email" into one clean value.
// Pure: no database, so it can be tested and used anywhere.
import { z } from "zod";

export type LoginIdentifier =
  | { kind: "email"; email: string }
  | { kind: "phone"; phone: string };

const emailSchema = z.email();

/**
 * Rwandan mobile numbers in the form +2507XXXXXXXX.
 * Accepts 07XXXXXXXX, 7XXXXXXXX, 2507XXXXXXXX and +2507XXXXXXXX, with spaces,
 * dashes, dots or brackets in between. Returns null for anything else.
 */
export function normaliseRwandaPhone(raw: string): string | null {
  const compact = raw.replace(/[\s\-.()]/g, "");
  const match = /^(?:\+?250|0)?(7\d{8})$/.exec(compact);
  return match ? `+250${match[1]}` : null;
}

export function parseIdentifier(raw: string): LoginIdentifier | null {
  const value = raw.trim();
  if (value.includes("@")) {
    const email = value.toLowerCase();
    return emailSchema.safeParse(email).success ? { kind: "email", email } : null;
  }
  const phone = normaliseRwandaPhone(value);
  return phone ? { kind: "phone", phone } : null;
}

/** Better Auth needs an email for every user. People with only a phone get this one. */
export function placeholderEmailForPhone(phone: string): string {
  return `${phone.replace(/\D/g, "")}@phone.invalid`;
}
