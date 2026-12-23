// Creating a group: the organisation, its first finance rules, a cycle of 12 periods,
// its plan, and the Chairman's membership. All inside one database transaction,
// with an audit log row (CLAUDE.md rules 6 and 7).
import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { placeholderEmailForPhone } from "@/lib/auth/identifier";
import { cycleEnd, cycleMonths, cycleName } from "@/lib/groups";

type Tx = Prisma.TransactionClient;

export interface GroupInput {
  name: string;
  code: string;
  /** First month of the first cycle. */
  startYear: number;
  startMonth: number;
  monthlySaving: number;
  loanRateBp: number;
  lateSavingAmande: number;
  /** Loan amande rate in basis points. 0 = no loan amande. */
  loanAmandeRateBp: number;
  planId: string;
}

export class GroupError extends Error {
  constructor(readonly code: "code-taken" | "email-taken" | "email-other-person" | "plan-missing") {
    super(code);
  }
}

/** The person with this phone number, or a new account without a password. */
export async function findOrCreatePerson(
  tx: Tx,
  p: { name: string; phone: string; email: string | null },
): Promise<{ id: string; name: string; hasLogin: boolean }> {
  const existing = await tx.user.findUnique({
    where: { phoneNumber: p.phone },
    select: { id: true, name: true, email: true, _count: { select: { accounts: { where: { providerId: "credential" } } } } },
  });
  if (existing) {
    if (p.email && p.email !== existing.email) throw new GroupError("email-other-person");
    return { id: existing.id, name: existing.name, hasLogin: existing._count.accounts > 0 };
  }
  if (p.email && (await tx.user.findUnique({ where: { email: p.email } }))) throw new GroupError("email-taken");
  const user = await tx.user.create({
    data: { id: randomUUID(), name: p.name, email: p.email ?? placeholderEmailForPhone(p.phone), phoneNumber: p.phone },
    select: { id: true, name: true },
  });
  return { ...user, hasLogin: false };
}

export async function createGroupTx(
  tx: Tx,
  input: GroupInput & { chairmanUserId: string; actorId: string; now: Date },
): Promise<{ organisationId: string; code: string; chairmanMembershipId: string }> {
  if (await tx.organisation.findUnique({ where: { code: input.code } })) throw new GroupError("code-taken");
  const plan = await tx.plan.findFirst({ where: { id: input.planId, active: true }, select: { id: true } });
  if (!plan) throw new GroupError("plan-missing");

  const org = await tx.organisation.create({ data: { code: input.code, name: input.name } });
  const months = cycleMonths(input.startYear, input.startMonth);

  await tx.organisationSettings.create({
    data: {
      organisationId: org.id,
      startsOn: months[0]!.startsOn,
      loanRateBp: input.loanRateBp,
      monthlySaving: input.monthlySaving,
      lateSavingAmande: input.lateSavingAmande,
      loanAmandeRateBp: input.loanAmandeRateBp,
      createdById: input.actorId,
    },
  });

  const cycle = await tx.cycle.create({
    data: {
      organisationId: org.id,
      name: cycleName(input.startYear, input.startMonth),
      startsOn: months[0]!.startsOn,
      endsOn: cycleEnd(input.startYear, input.startMonth),
    },
  });
  await tx.period.createMany({
    data: months.map((m) => ({ organisationId: org.id, cycleId: cycle.id, year: m.year, month: m.month, startsOn: m.startsOn })),
  });

  const today = new Date(Date.UTC(input.now.getUTCFullYear(), input.now.getUTCMonth(), input.now.getUTCDate()));
  await tx.subscription.create({
    data: { organisationId: org.id, planId: plan.id, startsOn: today, recordedById: input.actorId, note: "Set when the group was created" },
  });

  const chairman = await tx.membership.create({
    data: { organisationId: org.id, userId: input.chairmanUserId, role: "CHAIRMAN", memberNumber: 1, joinedOn: today },
  });
  await tx.cycleOpening.create({
    data: { organisationId: org.id, cycleId: cycle.id, membershipId: chairman.id, shares: 0 },
  });

  await tx.auditLog.create({
    data: {
      organisationId: org.id,
      actorId: input.actorId,
      action: "organisation.create",
      entityType: "Organisation",
      entityId: org.id,
      after: {
        code: org.code,
        name: org.name,
        planId: plan.id,
        cycle: cycle.name,
        loanRateBp: input.loanRateBp,
        monthlySaving: input.monthlySaving,
        lateSavingAmande: input.lateSavingAmande,
        loanAmandeRateBp: input.loanAmandeRateBp,
        chairmanUserId: input.chairmanUserId,
      },
    },
  });

  return { organisationId: org.id, code: org.code, chairmanMembershipId: chairman.id };
}
