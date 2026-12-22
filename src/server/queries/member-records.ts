// One member's records. Used by /my/[code] (the member) and by admins in step 5.
import "server-only";
import { requireMemberRecordAccess } from "@/server/access";
import { prisma } from "@/server/db";

export async function getMemberTransactions(code: string, membershipId: string) {
  const { organisation, target } = await requireMemberRecordAccess(code, membershipId);
  return prisma.transaction.findMany({
    where: { organisationId: organisation.id, membershipId: target.id },
    orderBy: [{ occurredOn: "desc" }, { recordedAt: "desc" }],
    select: {
      id: true,
      type: true,
      amount: true,
      status: true,
      occurredOn: true,
      reversesId: true,
    },
  });
}
