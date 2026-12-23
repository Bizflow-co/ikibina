// The money rules a group's admins see on the settings page.
import "server-only";
import { requireOrgAdmin } from "@/server/access";
import { prisma } from "@/server/db";
import { settingsFor } from "@/server/queries/loans";

const ruleSelect = {
  id: true,
  startsOn: true,
  monthlySaving: true,
  loanRateBp: true,
  lateSavingAmande: true,
  loanAmandeRateBp: true,
} as const;

/** Chairman or Treasurer only: the rules in force now and any change saved for later. */
export async function getGroupRules(code: string) {
  const ctx = await requireOrgAdmin(code);
  const now = new Date();
  const all = await prisma.organisationSettings.findMany({
    where: { organisationId: ctx.organisation.id },
    orderBy: { startsOn: "asc" },
    select: ruleSelect,
  });
  const current = settingsFor(all, now);
  const scheduled = all.find((s) => s.startsOn.getTime() > now.getTime()) ?? null;
  const nextStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  return { ctx, current, scheduled, nextStart };
}
