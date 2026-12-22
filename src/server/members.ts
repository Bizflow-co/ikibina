"use server";
// Adding, editing and deactivating members. Organisation Admins only.
// Members are never deleted: someone who leaves is marked INACTIVE and keeps their records.
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { formatDate } from "@/lib/format";
import { normaliseRwandaPhone, placeholderEmailForPhone } from "@/lib/auth/identifier";
import { en } from "@/messages/en";
import { requireOrgAdmin } from "@/server/access";
import { isOrgAdmin } from "@/server/access-policy";
import { prisma } from "@/server/db";
import { issueInvite } from "@/server/invite-core";
import { hasRoomForMember } from "@/server/plan-limit";

const m = en.members;

type Field = "name" | "phone" | "email" | "joinedOn" | "openingShares";

export interface MemberFormState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Partial<Record<Field, string>>;
  /** After adding: the new member and their invite link (shown once). */
  added?: { membershipId: string; name: string; invite: { url: string; expiresOn: string } | null };
}

export interface ActionResult {
  ok: boolean;
  error?: string;
}

class FieldError extends Error {
  constructor(
    readonly field: Field,
    message: string,
  ) {
    super(message);
  }
}

function refresh(code: string) {
  revalidatePath(`/org/${code.toUpperCase()}`, "layout");
}

const detailsSchema = z.object({
  name: z.string().trim().min(2, m.errors.name).max(100, m.errors.name),
  phone: z.string().trim().max(30),
  email: z.union([z.literal(""), z.email({ error: m.errors.email }).max(200)]),
});

type Details =
  | { errors: NonNullable<MemberFormState["fieldErrors"]>; data?: undefined }
  | { errors?: undefined; data: { name: string; phone: string; email: string | null } };

function readDetails(formData: FormData): Details {
  const parsed = detailsSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
  });
  if (!parsed.success) {
    const f = z.flattenError(parsed.error).fieldErrors;
    return { errors: { name: f.name?.[0], email: f.email?.[0] } };
  }
  const phone = normaliseRwandaPhone(parsed.data.phone);
  if (!phone) return { errors: { phone: m.errors.phone } };
  return { data: { name: parsed.data.name, phone, email: parsed.data.email || null } };
}

const today = () => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};

/**
 * Adds a person to the group. If someone already has this phone number (for
 * example from another group), the same account is used, so they keep one login.
 * A person without a password gets a one-time invite link.
 */
export async function addMember(code: string, _prev: MemberFormState, formData: FormData): Promise<MemberFormState> {
  const ctx = await requireOrgAdmin(code);
  const details = readDetails(formData);
  if (details.errors) return { fieldErrors: details.errors };
  const { name, phone, email } = details.data;

  const joinedRaw = String(formData.get("joinedOn") ?? "");
  const joined = z.iso.date().safeParse(joinedRaw);
  if (!joined.success) return { fieldErrors: { joinedOn: m.errors.unknown } };
  const openingRaw = String(formData.get("openingShares") ?? "0").replace(/[\s,]/g, "") || "0";
  if (!/^\d{1,12}$/.test(openingRaw)) return { fieldErrors: { openingShares: m.errors.openingShares } };
  const openingShares = Number(openingRaw);

  const orgId = ctx.organisation.id;
  try {
    const added = await prisma.$transaction(async (tx) => {
      if (!(await hasRoomForMember(tx, orgId))) throw new Error("plan-limit");
      let user = await tx.user.findUnique({
        where: { phoneNumber: phone },
        select: { id: true, name: true, email: true },
      });
      if (user) {
        const already = await tx.membership.findFirst({ where: { organisationId: orgId, userId: user.id } });
        if (already) throw new FieldError("phone", m.errors.phoneInGroup);
        if (email && email !== user.email) throw new FieldError("email", m.errors.emailOtherPerson);
      } else {
        if (email && (await tx.user.findUnique({ where: { email } }))) throw new FieldError("email", m.errors.emailTaken);
        const id = randomUUID();
        user = await tx.user.create({
          data: { id, name, email: email ?? placeholderEmailForPhone(phone), phoneNumber: phone },
          select: { id: true, name: true, email: true },
        });
      }

      const last = await tx.membership.findFirst({
        where: { organisationId: orgId },
        orderBy: { memberNumber: "desc" },
        select: { memberNumber: true },
      });
      const membership = await tx.membership.create({
        data: {
          organisationId: orgId,
          userId: user.id,
          role: "MEMBER",
          memberNumber: (last?.memberNumber ?? 0) + 1,
          joinedOn: new Date(`${joined.data}T00:00:00Z`),
          openingShares,
        },
      });
      // Opening shares fill the member's opening balance for the open cycle.
      const cycle = await tx.cycle.findFirst({
        where: { organisationId: orgId, status: "OPEN" },
        orderBy: { startsOn: "desc" },
        select: { id: true },
      });
      if (cycle) {
        await tx.cycleOpening.create({
          data: { organisationId: orgId, cycleId: cycle.id, membershipId: membership.id, shares: openingShares },
        });
      }
      await tx.auditLog.create({
        data: {
          organisationId: orgId,
          actorId: ctx.user.id,
          action: "membership.create",
          entityType: "Membership",
          entityId: membership.id,
          after: {
            userId: user.id,
            role: membership.role,
            memberNumber: membership.memberNumber,
            joinedOn: joined.data,
            openingShares,
          },
        },
      });

      const hasLogin = (await tx.account.count({ where: { userId: user.id, providerId: "credential" } })) > 0;
      let invite: { url: string; expiresOn: string } | null = null;
      if (!hasLogin) {
        const issued = await issueInvite(tx, { organisationId: orgId, membershipId: membership.id, actorId: ctx.user.id, now: new Date() });
        const base = process.env["BETTER_AUTH_URL"] ?? "http://localhost:3000";
        invite = { url: `${base}/invite/${issued.token}`, expiresOn: formatDate(issued.expiresAt) };
      }
      return { membershipId: membership.id, name: user.name, invite };
    });
    refresh(code);
    return { ok: true, added };
  } catch (error) {
    if (error instanceof FieldError) return { fieldErrors: { [error.field]: error.message } };
    if (error instanceof Error && error.message === "plan-limit") return { error: m.errors.planLimit };
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      return { error: m.errors.unknown };
    }
    console.error("Adding a member failed", error);
    return { error: m.errors.unknown };
  }
}

/** Name, phone and email. Only for people who are in this group alone. */
export async function updateMember(
  code: string,
  membershipId: string,
  _prev: MemberFormState,
  formData: FormData,
): Promise<MemberFormState> {
  const ctx = await requireOrgAdmin(code);
  const details = readDetails(formData);
  if (details.errors) return { fieldErrors: details.errors };
  const { name, phone, email } = details.data;
  const orgId = ctx.organisation.id;

  try {
    await prisma.$transaction(async (tx) => {
      const target = await tx.membership.findFirst({
        where: { id: z.string().max(64).parse(membershipId), organisationId: orgId },
        select: { user: { select: { id: true, name: true, email: true, phoneNumber: true, _count: { select: { memberships: true } } } } },
      });
      if (!target) throw new Error("not-found");
      const u = target.user;
      if (u._count.memberships > 1) throw new Error("shared");

      if (phone !== u.phoneNumber && (await tx.user.findUnique({ where: { phoneNumber: phone } }))) {
        throw new FieldError("phone", m.errors.phoneTaken);
      }
      const isPlaceholder = u.email.endsWith("@phone.invalid");
      // An empty email field keeps a real email; a placeholder follows the new phone number.
      const newEmail = email ?? (isPlaceholder ? placeholderEmailForPhone(phone) : u.email);
      if (newEmail !== u.email && (await tx.user.findUnique({ where: { email: newEmail } }))) {
        throw new FieldError("email", m.errors.emailTaken);
      }
      await tx.user.update({
        where: { id: u.id },
        data: { name, phoneNumber: phone, email: newEmail, emailVerified: newEmail === u.email ? undefined : false },
      });
      await tx.auditLog.create({
        data: {
          organisationId: orgId,
          actorId: ctx.user.id,
          action: "user.update",
          entityType: "User",
          entityId: u.id,
          before: { name: u.name, phoneNumber: u.phoneNumber, email: u.email },
          after: { name, phoneNumber: phone, email: newEmail },
        },
      });
    });
  } catch (error) {
    if (error instanceof FieldError) return { fieldErrors: { [error.field]: error.message } };
    if (error instanceof Error && error.message === "shared") return { error: m.errors.shared };
    console.error("Updating a member failed", error);
    return { error: m.errors.unknown };
  }
  refresh(code);
  return { ok: true };
}

/** Marks a member as left. Their records stay; they can no longer open the group. */
export async function deactivateMember(code: string, membershipId: string): Promise<ActionResult> {
  const ctx = await requireOrgAdmin(code);
  const orgId = ctx.organisation.id;
  if (membershipId === ctx.membership.id) return { ok: false, error: m.errors.self };
  try {
    await prisma.$transaction(async (tx) => {
      const target = await tx.membership.findFirst({
        where: { id: z.string().max(64).parse(membershipId), organisationId: orgId, status: "ACTIVE" },
        select: { id: true, role: true },
      });
      if (!target) throw new Error("not-found");
      if (isOrgAdmin(target.role)) {
        const admins = await tx.membership.count({
          where: { organisationId: orgId, status: "ACTIVE", role: { in: ["CHAIRMAN", "TREASURER"] } },
        });
        if (admins <= 1) throw new Error("last-admin");
      }
      const leftOn = today();
      await tx.membership.update({ where: { id: target.id }, data: { status: "INACTIVE", leftOn } });
      await tx.auditLog.create({
        data: {
          organisationId: orgId,
          actorId: ctx.user.id,
          action: "membership.deactivate",
          entityType: "Membership",
          entityId: target.id,
          before: { status: "ACTIVE" },
          after: { status: "INACTIVE", leftOn: leftOn.toISOString().slice(0, 10) },
        },
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message === "last-admin") return { ok: false, error: m.errors.lastAdmin };
    console.error("Deactivating a member failed", error);
    return { ok: false, error: m.errors.unknown };
  }
  refresh(code);
  return { ok: true };
}

export async function reactivateMember(code: string, membershipId: string): Promise<ActionResult> {
  const ctx = await requireOrgAdmin(code);
  const orgId = ctx.organisation.id;
  try {
    await prisma.$transaction(async (tx) => {
      const target = await tx.membership.findFirst({
        where: { id: z.string().max(64).parse(membershipId), organisationId: orgId, status: "INACTIVE" },
        select: { id: true, leftOn: true },
      });
      if (!target) throw new Error("not-found");
      if (!(await hasRoomForMember(tx, orgId))) throw new Error("plan-limit");
      await tx.membership.update({ where: { id: target.id }, data: { status: "ACTIVE", leftOn: null } });
      await tx.auditLog.create({
        data: {
          organisationId: orgId,
          actorId: ctx.user.id,
          action: "membership.reactivate",
          entityType: "Membership",
          entityId: target.id,
          before: { status: "INACTIVE", leftOn: target.leftOn?.toISOString().slice(0, 10) ?? null },
          after: { status: "ACTIVE" },
        },
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message === "plan-limit") return { ok: false, error: m.errors.planLimit };
    console.error("Reactivating a member failed", error);
    return { ok: false, error: m.errors.unknown };
  }
  refresh(code);
  return { ok: true };
}
