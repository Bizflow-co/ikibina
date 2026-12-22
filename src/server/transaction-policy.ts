// Rules for recording, confirming and reversing records (RULES.md §6). Pure, so they
// are tested alone and the server actions only apply them.
import type { PeriodStatus, Role, TransactionStatus } from "@/generated/prisma/enums";
import { displayState, type LedgerRecord } from "@/lib/money";
import { isOrgAdmin } from "@/server/access-policy";

/** Types an admin can record from the transactions page in step 5. Loans and amande come in step 6. */
export const ADMIN_RECORD_TYPES = ["DEPOSIT", "BANK_CHARGE"] as const;
export type AdminRecordType = (typeof ADMIN_RECORD_TYPES)[number];

/** The Treasurer's own records count at once. Everyone else's wait for the Treasurer. */
export function statusOnCreate(role: Role, source: "admin" | "member"): TransactionStatus {
  return source === "admin" && role === "TREASURER" ? "CONFIRMED" : "PENDING";
}

/** Only the Treasurer confirms or rejects. */
export function canConfirm(role: Role): boolean {
  return role === "TREASURER";
}

export type ReverseRefusal = "not-admin" | "not-confirmed" | "already-reversed" | "is-reversal" | "period-closed";

/** Chairman or Treasurer, a confirmed record not yet reversed, in an open period. */
export function reverseRefusal(
  role: Role,
  record: Pick<LedgerRecord, "status" | "reversesId" | "isReversed">,
  periodStatus: PeriodStatus,
): ReverseRefusal | null {
  if (!isOrgAdmin(role)) return "not-admin";
  const state = displayState(record);
  if (state === "REVERSAL") return "is-reversal";
  if (state === "REVERSED") return "already-reversed";
  if (state !== "CONFIRMED") return "not-confirmed";
  if (periodStatus !== "OPEN") return "period-closed";
  return null;
}

/** A record's date must fall inside its period's month. */
export function dateInPeriod(date: Date, period: { year: number; month: number }): boolean {
  return date.getUTCFullYear() === period.year && date.getUTCMonth() + 1 === period.month;
}
