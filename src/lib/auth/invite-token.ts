// One-time invite links. Only the hash of a token is saved, so a database leak
// does not give working links.
import { createHash, randomBytes } from "node:crypto";

/** Invite links work for 7 days. */
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function generateInviteToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashInviteToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type InviteState = "ok" | "missing" | "used" | "expired";

export function checkInvite(
  invite: { usedAt: Date | null; expiresAt: Date } | null,
  now: Date,
): InviteState {
  if (!invite) return "missing";
  if (invite.usedAt) return "used";
  if (invite.expiresAt.getTime() <= now.getTime()) return "expired";
  return "ok";
}
