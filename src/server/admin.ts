"use server";
// Super admin actions: register a group, change plans, set a group's plan.
// The super admin never reads or changes one member's money records (CLAUDE.md rule 8).
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formatDate, parseAmount } from "@/lib/format";
import { normaliseRwandaPhone } from "@/lib/auth/identifier";
import { roomForMember } from "@/lib/groups";
import { en } from "@/messages/en";
import { requireSuperAdmin } from "@/server/access";
import { prisma } from "@/server/db";
import { createGroupTx, findOrCreatePerson, GroupError } from "@/server/group-core";
import { parseGroupForm } from "@/server/group-form";
import type { GroupFormState } from "@/server/groups";
import { issueInvite } from "@/server/invite-core";

const e = en.groups.errors;

export interface ActionResult {
  ok: boolean;
  error?: string;
}

/** Registers a group and its first Chairman, who gets an invite link if they have no password. */
export async function registerGroup(_prev: GroupFormState, formData: FormData): Promise<GroupFormState> {
  const admin = await requireSuperAdmin();
  const parsed = parseGroupForm(formData, String(formData.get("plan") ?? ""));
  const fieldErrors: NonNullable<GroupFormState["fieldErrors"]> = { ...(parsed.errors ?? {}) };

  const chairmanName = z.string().trim().min(2).max(100).safeParse(String(formData.get("chairmanName") ?? ""));
  if (!chairmanName.success) fieldErrors.chairmanName = en.members.errors.name;
  const phone = normaliseRwandaPhone(String(formData.get("chairmanPhone") ?? ""));
  if (!phone) fieldErrors.chairmanPhone = en.members.errors.phone;
  const emailRaw = String(formData.get("chairmanEmail") ?? "").trim().toLowerCase();
  const email = z.union([z.literal(""), z.email().max(200)]).safeParse(emailRaw);
  if (!email.success) fieldErrors.chairmanEmail = en.members.errors.email;

  if (parsed.errors || Object.keys(fieldErrors).length > 0 || !phone || !chairmanName.success) return { fieldErrors };

  try {
    const created = await prisma.$transaction(async (tx) => {
      const person = await findOrCreatePerson(tx, { name: chairmanName.data, phone, email: emailRaw || null });
      if ((await tx.user.findUnique({ where: { id: person.id }, select: { isSuperAdmin: true } }))?.isSuperAdmin) {
        throw new Error("chairman-is-super-admin");
      }
      const now = new Date();
      const group = await createGroupTx(tx, { ...parsed.data, chairmanUserId: person.id, actorId: admin.id, now });
      let invite: { url: string; expiresOn: string } | null = null;
      if (!person.hasLogin) {
        const issued = await issueInvite(tx, {
          organisationId: group.organisationId,
          membershipId: group.chairmanMembershipId,
          actorId: admin.id,
          now,
        });
        const base = process.env["BETTER_AUTH_URL"] ?? "http://localhost:3000";
        invite = { url: `${base}/invite/${issued.token}`, expiresOn: formatDate(issued.expiresAt) };
      }
      return { code: group.code, name: parsed.data.name, invite };
    });
    revalidatePath("/admin", "layout");
    return { created };
  } catch (error) {
    if (error instanceof GroupError) {
      if (error.code === "code-taken") return { fieldErrors: { code: e.codeTaken } };
      if (error.code === "email-taken") return { fieldErrors: { chairmanEmail: en.members.errors.emailTaken } };
      if (error.code === "email-other-person") return { fieldErrors: { chairmanEmail: en.members.errors.emailOtherPerson } };
      return { fieldErrors: { plan: e.plan } };
    }
    if (error instanceof Error && error.message === "chairman-is-super-admin") {
      return { fieldErrors: { chairmanPhone: e.superAdmin } };
    }
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      return { fieldErrors: { code: e.codeTaken } };
    }
    console.error("Registering a group failed", error);
    return { error: e.unknown };
  }
}

export interface PlanFormState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Partial<Record<"name" | "price" | "maxMembers", string>>;
}

/** Price and member limit, recorded by hand. Groups already over a new limit keep their members. */
export async function updatePlan(planId: string, _prev: PlanFormState, formData: FormData): Promise<PlanFormState> {
  const admin = await requireSuperAdmin();
  const name = z.string().trim().min(2).max(50).safeParse(String(formData.get("name") ?? ""));
  const price = parseAmount(String(formData.get("price") ?? ""));
  const maxRaw = String(formData.get("maxMembers") ?? "").trim();
  const maxMembers = maxRaw === "" ? null : parseAmount(maxRaw);
  const active = formData.get("active") === "on";
  const fieldErrors: PlanFormState["fieldErrors"] = {};
  if (!name.success) fieldErrors.name = e.planName;
  if (price === null) fieldErrors.price = en.form.amountInvalid;
  if (maxRaw !== "" && (maxMembers === null || maxMembers < 1)) fieldErrors.maxMembers = e.maxMembers;
  if (Object.keys(fieldErrors).length > 0 || !name.success || price === null) return { fieldErrors };

  try {
    await prisma.$transaction(async (tx) => {
      const before = await tx.plan.findUniqueOrThrow({ where: { id: z.string().max(64).parse(planId) } });
      const after = await tx.plan.update({
        where: { id: before.id },
        data: { name: name.data, pricePerMonth: price, maxMembers, active },
      });
      await tx.auditLog.create({
        data: {
          organisationId: null,
          actorId: admin.id,
          action: "plan.update",
          entityType: "Plan",
          entityId: before.id,
          before: { name: before.name, pricePerMonth: before.pricePerMonth, maxMembers: before.maxMembers, active: before.active },
          after: { name: after.name, pricePerMonth: after.pricePerMonth, maxMembers: after.maxMembers, active: after.active },
        },
      });
    });
  } catch (error) {
    console.error("Updating a plan failed", error);
    return { error: e.unknown };
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}

/** Moves a group to another plan. Refused if the group already has more active members than the plan allows. */
export async function setGroupPlan(organisationId: string, planId: string): Promise<ActionResult> {
  const admin = await requireSuperAdmin();
  const orgId = z.string().max(64).parse(organisationId);
  try {
    await prisma.$transaction(async (tx) => {
      const plan = await tx.plan.findFirst({ where: { id: z.string().max(64).parse(planId), active: true } });
      if (!plan) throw new Error("plan-missing");
      const active = await tx.membership.count({ where: { organisationId: orgId, status: "ACTIVE" } });
      // The new plan must fit everyone already in the group.
      if (plan.maxMembers !== null && !roomForMember(active - 1, plan.maxMembers)) throw new Error("too-many");
      const now = new Date();
      const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      const current = await tx.subscription.findMany({ where: { organisationId: orgId, status: "ACTIVE" }, select: { id: true, planId: true } });
      if (current.length === 1 && current[0]!.planId === plan.id) return;
      await tx.subscription.updateMany({
        where: { organisationId: orgId, status: "ACTIVE" },
        data: { status: "CANCELLED", endsOn: today },
      });
      const sub = await tx.subscription.create({
        data: { organisationId: orgId, planId: plan.id, startsOn: today, recordedById: admin.id, note: "Changed by the super admin" },
      });
      await tx.auditLog.create({
        data: {
          organisationId: orgId,
          actorId: admin.id,
          action: "subscription.change",
          entityType: "Subscription",
          entityId: sub.id,
          before: { planIds: current.map((c) => c.planId) },
          after: { planId: plan.id },
        },
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message === "too-many") return { ok: false, error: e.tooManyForPlan };
    if (error instanceof Error && error.message === "plan-missing") return { ok: false, error: e.plan };
    console.error("Changing a group's plan failed", error);
    return { ok: false, error: e.unknown };
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}
