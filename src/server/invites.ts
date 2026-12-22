"use server";
// Invite server actions. createInvite gets its button on the members page in step 5.
import { hashPassword } from "better-auth/crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { en } from "@/messages/en";
import { landingPathFor, requireOrgAdmin } from "@/server/access";
import { auth, MIN_PASSWORD_LENGTH } from "@/server/auth";
import { prisma } from "@/server/db";
import { InviteError, issueInvite, redeemInvite } from "@/server/invite-core";

export type CreateInviteResult =
  | { ok: true; url: string; expiresAt: string }
  | { ok: false; reason: "member-not-found" | "already-has-login" };

/** Organisation Admin only. Returns the link to share; it is shown once. */
export async function createInvite(code: string, membershipId: string): Promise<CreateInviteResult> {
  const ctx = await requireOrgAdmin(code);
  const id = z.string().min(1).max(64).parse(membershipId);
  try {
    const { token, expiresAt } = await prisma.$transaction((tx) =>
      issueInvite(tx, { organisationId: ctx.organisation.id, membershipId: id, actorId: ctx.user.id, now: new Date() }),
    );
    const base = process.env["BETTER_AUTH_URL"] ?? "http://localhost:3000";
    return { ok: true, url: `${base}/invite/${token}`, expiresAt: expiresAt.toISOString() };
  } catch (error) {
    if (error instanceof InviteError && (error.code === "member-not-found" || error.code === "already-has-login")) {
      return { ok: false, reason: error.code };
    }
    throw error;
  }
}

export interface AcceptInviteState {
  error?: string;
  fieldErrors?: { password?: string; confirm?: string };
}

const acceptSchema = z
  .object({
    token: z.string().min(1).max(200),
    password: z
      .string()
      .min(MIN_PASSWORD_LENGTH, en.invite.errors.tooShort(MIN_PASSWORD_LENGTH))
      .max(128, en.invite.errors.tooLong),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: en.invite.errors.noMatch });

/** Public: the token is the permission. It works once, before it expires. */
export async function acceptInvite(_prev: AcceptInviteState, formData: FormData): Promise<AcceptInviteState> {
  const parsed = acceptSchema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) {
    const fields = z.flattenError(parsed.error).fieldErrors;
    if (fields.token) return { error: en.invite.states.missing };
    return { fieldErrors: { password: fields.password?.[0], confirm: fields.confirm?.[0] } };
  }

  const { token, password } = parsed.data;
  const passwordHash = await hashPassword(password);
  let email: string;
  try {
    ({ email } = await prisma.$transaction((tx) => redeemInvite(tx, { token, passwordHash, now: new Date() })));
  } catch (error) {
    if (error instanceof InviteError) {
      const state = error.code === "expired" || error.code === "used" ? error.code : "missing";
      return { error: error.code === "already-has-login" ? en.invite.states.used : en.invite.states[state] };
    }
    console.error("Invite failed", error);
    return { error: en.invite.errors.unknown };
  }

  // Sign the member in straight away with the new password.
  const result = await auth.api.signInEmail({ body: { email, password, rememberMe: true }, headers: await headers() });
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: result.user.id },
    select: { id: true, name: true, isSuperAdmin: true },
  });
  redirect(await landingPathFor(user));
}
