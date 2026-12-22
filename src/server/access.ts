// Permission helpers. Every page, query and server action starts with one of these.
// They read the session on the server; hiding a button is not security.
//
// Refusals use notFound(), so a person cannot tell whether another group or
// member even exists.
import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { Role } from "@/generated/prisma/enums";
import { ADMIN_ROLES, canViewMemberRecords, landingPath } from "@/server/access-policy";
import { auth } from "@/server/auth";
import { prisma } from "@/server/db";

export interface SessionUser {
  id: string;
  name: string;
  isSuperAdmin: boolean;
}

export interface MembershipContext {
  user: SessionUser;
  membership: { id: string; role: Role; memberNumber: number };
  organisation: { id: string; code: string; name: string };
}

/**
 * The logged-in user, or null. `cache` keeps the answer for one request, so many
 * components can ask without extra database reads.
 */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  // Read the flags from the database, not from the cookie, so changes apply at once.
  return prisma.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, name: true, isSuperAdmin: true },
  });
});

/** Logged in, or sent to /login. */
export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

/** Super admin only. */
export async function requireSuperAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (!user.isSuperAdmin) notFound();
  return user;
}

/**
 * An active member of the group with this code. The super admin is refused even
 * here: they see groups and totals, never one member's records (CLAUDE.md rule 8).
 */
export const requireMembership = cache(async (code: string): Promise<MembershipContext> => {
  const user = await requireUser();
  if (user.isSuperAdmin) notFound();
  const found = await prisma.membership.findFirst({
    where: { userId: user.id, status: "ACTIVE", organisation: { code: code.toUpperCase() } },
    select: {
      id: true,
      role: true,
      memberNumber: true,
      organisation: { select: { id: true, code: true, name: true } },
    },
  });
  if (!found) notFound();
  const { organisation, ...membership } = found;
  return { user, membership, organisation };
});

/** The membership must have one of these roles. */
export function requireRole(ctx: MembershipContext, roles: readonly Role[]): MembershipContext {
  if (!roles.includes(ctx.membership.role)) notFound();
  return ctx;
}

/** Chairman or Treasurer of this group. */
export async function requireOrgAdmin(code: string): Promise<MembershipContext> {
  return requireRole(await requireMembership(code), ADMIN_ROLES);
}

/**
 * May the logged-in person see this member's records? Yes for the member themself
 * and for an admin of the same group. The target is always looked up inside the
 * caller's own group.
 */
export async function requireMemberRecordAccess(code: string, membershipId: string) {
  const ctx = await requireMembership(code);
  const target = await prisma.membership.findFirst({
    where: { id: membershipId, organisationId: ctx.organisation.id },
    select: { id: true, organisationId: true },
  });
  if (
    !target ||
    !canViewMemberRecords(
      { membershipId: ctx.membership.id, organisationId: ctx.organisation.id, role: ctx.membership.role },
      { membershipId: target.id, organisationId: target.organisationId },
    )
  ) {
    notFound();
  }
  return { ...ctx, target };
}

/** The groups this user belongs to, for /orgs. */
export async function listMyMemberships(userId: string) {
  return prisma.membership.findMany({
    where: { userId, status: "ACTIVE" },
    select: { role: true, organisation: { select: { code: true, name: true } } },
    orderBy: { organisation: { name: "asc" } },
  });
}

/** Where this user goes after login. */
export async function landingPathFor(user: SessionUser): Promise<string> {
  if (user.isSuperAdmin) return "/admin";
  return landingPath(user, await listMyMemberships(user.id));
}
