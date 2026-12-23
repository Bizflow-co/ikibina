"use server";
// A group's money rules (RULES.md §6 "Group settings"). The Chairman or the Treasurer
// may change them. A change starts with the next month, so months already started keep
// their rules and past interest and amande never change. Every change is audited.
import { revalidatePath } from "next/cache";
import { percentToBp } from "@/lib/groups";
import { parseAmount } from "@/lib/format";
import { en } from "@/messages/en";
import { requireOrgAdmin } from "@/server/access";
import { prisma } from "@/server/db";
import { settingsFor } from "@/server/queries/loans";

const t = en.settings;

export type RulesField = "monthlySaving" | "loanRate" | "lateSavingAmande" | "loanAmandeRate";

export interface RulesState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Partial<Record<RulesField, string>>;
}

/** The first day of next month, in UTC: when a change starts. */
function nextMonthStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

export async function updateRules(code: string, _prev: RulesState, formData: FormData): Promise<RulesState> {
  const ctx = await requireOrgAdmin(code);
  const get = (k: string) => String(formData.get(k) ?? "");
  const monthlySaving = parseAmount(get("monthlySaving"));
  const loanRateBp = percentToBp(get("loanRate"));
  const lateSavingAmande = parseAmount(get("lateSavingAmande"));
  const loanAmandeRateBp = percentToBp(get("loanAmandeRate"));
  const fieldErrors: RulesState["fieldErrors"] = {};
  if (monthlySaving === null || monthlySaving <= 0) fieldErrors.monthlySaving = en.form.amountInvalid;
  if (loanRateBp === null) fieldErrors.loanRate = en.groups.errors.loanRate;
  if (lateSavingAmande === null) fieldErrors.lateSavingAmande = en.groups.errors.amande;
  if (loanAmandeRateBp === null) fieldErrors.loanAmandeRate = en.groups.errors.loanRate;
  if (monthlySaving === null || loanRateBp === null || lateSavingAmande === null || loanAmandeRateBp === null) {
    return { fieldErrors };
  }

  const orgId = ctx.organisation.id;
  const startsOn = nextMonthStart();
  const next = { monthlySaving, loanRateBp, lateSavingAmande, loanAmandeRateBp };
  try {
    const changed = await prisma.$transaction(async (tx) => {
      const all = await tx.organisationSettings.findMany({
        where: { organisationId: orgId },
        select: { id: true, startsOn: true, monthlySaving: true, loanRateBp: true, lateSavingAmande: true, loanAmandeRateBp: true },
      });
      const scheduled = all.find((s) => s.startsOn.getTime() === startsOn.getTime());
      const before = scheduled ?? settingsFor(all, new Date());
      const beforeView = before
        ? {
            monthlySaving: before.monthlySaving,
            loanRateBp: before.loanRateBp,
            lateSavingAmande: before.lateSavingAmande,
            loanAmandeRateBp: before.loanAmandeRateBp ?? 0,
          }
        : null;
      if (beforeView && Object.entries(next).every(([k, v]) => beforeView[k as keyof typeof next] === v)) return false;

      // A version for next month has not started yet, so it may still be replaced.
      const saved = scheduled
        ? await tx.organisationSettings.update({ where: { id: scheduled.id }, data: next })
        : await tx.organisationSettings.create({
            data: { organisationId: orgId, startsOn, createdById: ctx.user.id, ...next },
          });
      await tx.auditLog.create({
        data: {
          organisationId: orgId,
          actorId: ctx.user.id,
          action: "settings.update",
          entityType: "OrganisationSettings",
          entityId: saved.id,
          ...(beforeView ? { before: beforeView } : {}),
          after: { ...next, startsOn: startsOn.toISOString().slice(0, 10) },
        },
      });
      return true;
    });
    if (!changed) return { error: t.noChange };
  } catch (error) {
    console.error("Saving settings failed", error);
    return { error: en.loans.errors.unknown };
  }
  revalidatePath(`/org/${code.toUpperCase()}`, "layout");
  return { ok: true };
}
