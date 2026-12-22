// One way to show money, dates and periods everywhere (docs/DESIGN.md §3).
// Pure: safe in server and client components.

const groupDigits = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** formatRWF(1234000) → "RWF 1,234,000". Negative amounts get a real minus sign. */
export function formatRWF(amount: number): string {
  const digits = groupDigits.format(Math.abs(amount));
  return amount < 0 ? `− RWF ${digits}` : `RWF ${digits}`;
}

/** "+ RWF 50,000" for money in, "− RWF 910,000" for money out. */
export function formatSignedRWF(amount: number, direction: "in" | "out"): string {
  return `${direction === "in" ? "+" : "−"} RWF ${groupDigits.format(Math.abs(amount))}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/** A calendar date stored at midnight UTC → "5 Dec 2026". */
export function formatDate(date: Date): string {
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** "2026-12-05", for <input type="date">. */
export function toDateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** "December 2026". */
export function periodLabel(period: { year: number; month: number }): string {
  return `${MONTHS_LONG[period.month - 1]} ${period.year}`;
}

/** "IK" from "Ineza Kalisa". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
}

/** Parses "50,000" or "50 000" typed by a person. Returns null unless it is a whole number. */
export function parseAmount(raw: string): number | null {
  const compact = raw.replace(/[\s,]/g, "");
  if (!/^\d{1,12}$/.test(compact)) return null;
  const value = Number(compact);
  return Number.isSafeInteger(value) ? value : null;
}

/** "Dec", for chart axes. */
export function periodShort(period: { month: number }): string {
  return MONTHS[period.month - 1] ?? "";
}
