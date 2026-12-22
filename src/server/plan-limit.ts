// The member limit from a group's plan. Plans are recorded by hand (no online payment).
import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { roomForMember } from "@/lib/groups";

type Tx = Prisma.TransactionClient;

/** The group's current plan: its newest ACTIVE subscription. */
export async function currentPlan(tx: Tx, organisationId: string) {
  const sub = await tx.subscription.findFirst({
    where: { organisationId, status: "ACTIVE" },
    orderBy: { startsOn: "desc" },
    select: { plan: { select: { id: true, name: true, maxMembers: true } } },
  });
  return sub?.plan ?? null;
}

/** True when one more active member fits in the plan. A group with no plan has no limit. */
export async function hasRoomForMember(tx: Tx, organisationId: string): Promise<boolean> {
  const plan = await currentPlan(tx, organisationId);
  if (!plan) return true;
  const active = await tx.membership.count({ where: { organisationId, status: "ACTIVE" } });
  return roomForMember(active, plan.maxMembers);
}
