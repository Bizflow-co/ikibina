// Reads the "new group" form, shared by /orgs and /admin.
import "server-only";
import { z } from "zod";
import { normaliseGroupCode, percentToBp } from "@/lib/groups";
import { parseAmount } from "@/lib/format";
import { en } from "@/messages/en";
import type { GroupInput } from "@/server/group-core";

const e = en.groups.errors;

export type GroupField = "name" | "code" | "start" | "monthlySaving" | "loanRate" | "lateSavingAmande" | "loanAmandeRate" | "plan";

export function parseGroupForm(
  formData: FormData,
  planId: string,
): { data: GroupInput; errors?: undefined } | { data?: undefined; errors: Partial<Record<GroupField, string>> } {
  const get = (k: string) => String(formData.get(k) ?? "");
  const errors: Partial<Record<GroupField, string>> = {};

  const name = z.string().trim().min(3).max(100).safeParse(get("name"));
  if (!name.success) errors.name = e.name;
  const code = normaliseGroupCode(get("code"));
  if (!code) errors.code = e.code;
  const start = /^(\d{4})-(\d{2})$/.exec(get("start"));
  const startYear = start ? Number(start[1]) : 0;
  const startMonth = start ? Number(start[2]) : 0;
  if (!start || startMonth < 1 || startMonth > 12 || startYear < 2000 || startYear > 2100) errors.start = e.start;
  const monthlySaving = parseAmount(get("monthlySaving"));
  if (monthlySaving === null || monthlySaving <= 0) errors.monthlySaving = en.form.amountInvalid;
  const loanRateBp = percentToBp(get("loanRate"));
  if (loanRateBp === null) errors.loanRate = e.loanRate;
  const lateSavingAmande = parseAmount(get("lateSavingAmande"));
  if (lateSavingAmande === null) errors.lateSavingAmande = e.amande;
  const loanAmandeRateBp = percentToBp(get("loanAmandeRate"));
  if (loanAmandeRateBp === null) errors.loanAmandeRate = e.loanRate;
  if (!planId) errors.plan = e.plan;

  if (Object.keys(errors).length > 0 || !code || monthlySaving === null || loanRateBp === null || lateSavingAmande === null || loanAmandeRateBp === null) {
    return { errors };
  }
  return {
    data: {
      name: name.data!,
      code,
      startYear,
      startMonth,
      monthlySaving,
      loanRateBp,
      lateSavingAmande,
      loanAmandeRateBp,
      planId,
    },
  };
}
