// Invite database work. Takes a transaction client, so the server actions and the
// dev script (scripts/make-invite.ts) share one tested path.
// No "server-only" import here, because the dev script runs outside Next.js.
// Never import this from a client component.
import type { Prisma } from "@/generated/prisma/client";
import {
  INVITE_TTL_MS,
  checkInvite,
  generateInviteToken,
  hashInviteToken,
  type InviteState,
} from "@/lib/auth/invite-token";

type Tx = Prisma.TransactionClient;

export class InviteError extends Error {
  constructor(readonly code: "member-not-found" | "already-has-login" | Exclude<InviteState, "ok">) {
    super(code);
    this.name = "InviteError";
  }
}

/**
 * Makes a new invite for a member of this group. Older unused invites for the same
 * member stop working. Writes an audit log row. Returns the token, which is shown
 * once and never saved.
 */
export async function issueInvite(
  tx: Tx,
  input: { organisationId: string; membershipId: string; actorId: string; now: Date },
): Promise<{ token: string; expiresAt: Date }> {
  const { organisationId, membershipId, actorId, now } = input;
  const membership = await tx.membership.findFirst({
    where: { id: membershipId, organisationId, status: "ACTIVE" },
    select: { id: true, userId: true, user: { select: { accounts: { where: { providerId: "credential" }, select: { id: true } } } } },
  });
  if (!membership) throw new InviteError("member-not-found");
  // Someone who already has a password (for example from another group) just signs in.
  if (membership.user.accounts.length > 0) throw new InviteError("already-has-login");

  await tx.invite.updateMany({
    where: { organisationId, membershipId, usedAt: null, expiresAt: { gt: now } },
    data: { expiresAt: now },
  });

  const token = generateInviteToken();
  const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);
  const invite = await tx.invite.create({
    data: { organisationId, membershipId, tokenHash: hashInviteToken(token), expiresAt, createdById: actorId },
  });
  await tx.auditLog.create({
    data: {
      organisationId,
      actorId,
      action: "invite.create",
      entityType: "Invite",
      entityId: invite.id,
      after: { membershipId, expiresAt: expiresAt.toISOString() },
    },
  });
  return { token, expiresAt };
}

/** Finds the invite for a token, for showing the page. */
export async function findInvite(tx: Tx, token: string, now: Date) {
  const invite = await tx.invite.findUnique({
    where: { tokenHash: hashInviteToken(token) },
    select: {
      id: true,
      usedAt: true,
      expiresAt: true,
      organisation: { select: { name: true } },
      membership: { select: { user: { select: { name: true } } } },
    },
  });
  return { state: checkInvite(invite, now), invite };
}

/**
 * Uses the invite once and saves the member's password. Run inside one database
 * transaction: if anything fails, the invite stays unused.
 */
export async function redeemInvite(
  tx: Tx,
  input: { token: string; passwordHash: string; now: Date },
): Promise<{ userId: string; email: string }> {
  const { token, passwordHash, now } = input;
  const { state, invite } = await findInvite(tx, token, now);
  if (state !== "ok" || !invite) throw new InviteError(state === "ok" ? "missing" : state);

  // Only one request can win this update, so a link can never be used twice.
  const claimed = await tx.invite.updateMany({
    where: { id: invite.id, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (claimed.count !== 1) throw new InviteError("used");

  const full = await tx.invite.findUniqueOrThrow({
    where: { id: invite.id },
    select: {
      organisationId: true,
      membership: { select: { user: { select: { id: true, email: true, accounts: { where: { providerId: "credential" }, select: { id: true } } } } } },
    },
  });
  const user = full.membership.user;
  if (user.accounts.length > 0) throw new InviteError("already-has-login");

  await tx.account.create({
    data: { id: crypto.randomUUID(), userId: user.id, accountId: user.id, providerId: "credential", password: passwordHash },
  });
  await tx.auditLog.create({
    data: {
      organisationId: full.organisationId,
      actorId: user.id,
      action: "invite.accept",
      entityType: "Invite",
      entityId: invite.id,
      before: { usedAt: null },
      after: { usedAt: now.toISOString(), passwordSet: true },
    },
  });
  return { userId: user.id, email: user.email };
}
