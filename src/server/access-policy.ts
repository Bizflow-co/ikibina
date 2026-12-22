// Who may see what. Pure yes/no rules, used by src/server/access.ts and tested alone.
import type { Role } from "@/generated/prisma/enums";

/** Chairman and Treasurer are the Organisation Admins (RULES). */
export const ADMIN_ROLES = ["CHAIRMAN", "TREASURER"] as const satisfies readonly Role[];

export function isOrgAdmin(role: Role): boolean {
  return (ADMIN_ROLES as readonly Role[]).includes(role);
}

/** Where a person goes after login. Secretaries and members go to their own pages. */
export function landingPath(
  user: { isSuperAdmin: boolean },
  memberships: readonly { role: Role; organisation: { code: string } }[],
): string {
  if (user.isSuperAdmin) return "/admin";
  if (memberships.length !== 1) return "/orgs";
  const [only] = memberships;
  return isOrgAdmin(only.role) ? `/org/${only.organisation.code}` : `/my/${only.organisation.code}`;
}

/**
 * May this person see one member's records (savings, loans, transactions)?
 * Only inside the same group, and only an admin or the member themself.
 * The super admin has no membership, so never reaches this (CLAUDE.md rule 8).
 */
export function canViewMemberRecords(
  viewer: { membershipId: string; organisationId: string; role: Role },
  target: { membershipId: string; organisationId: string },
): boolean {
  if (viewer.organisationId !== target.organisationId) return false;
  return isOrgAdmin(viewer.role) || viewer.membershipId === target.membershipId;
}
