// Shared pieces for reading records, so every page counts money the same way.
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { LedgerRecord } from "@/lib/money";
import { prisma } from "@/server/db";

/** Select this with every record you want to total, then pass it to toLedger. */
export const ledgerSelect = {
  type: true,
  amount: true,
  status: true,
  reversesId: true,
  reversedBy: { select: { id: true } },
} satisfies Prisma.TransactionSelect;

type LedgerRow = Prisma.TransactionGetPayload<{ select: typeof ledgerSelect }>;

export function toLedger(row: LedgerRow): LedgerRecord {
  return {
    type: row.type,
    amount: row.amount,
    status: row.status,
    reversesId: row.reversesId,
    isReversed: row.reversedBy !== null,
  };
}

/** The group's open cycle (the newest one), or null. */
export async function getOpenCycle(organisationId: string) {
  return prisma.cycle.findFirst({
    where: { organisationId, status: "OPEN" },
    orderBy: { startsOn: "desc" },
    select: { id: true, name: true, startsOn: true, endsOn: true },
  });
}

/** Periods of the open cycle, newest first. */
export async function listCyclePeriods(organisationId: string, cycleId: string) {
  return prisma.period.findMany({
    where: { organisationId, cycleId },
    orderBy: [{ year: "desc" }, { month: "desc" }],
    select: { id: true, year: true, month: true, status: true },
  });
}
