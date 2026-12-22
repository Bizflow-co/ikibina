"use server";
// Login and logout. These are server actions: functions that run on the server and
// that a <form> can call directly.
import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ACCOUNT_RULE, IP_RULE } from "@/lib/auth/attempts";
import { parseIdentifier } from "@/lib/auth/identifier";
import { en } from "@/messages/en";
import { landingPathFor } from "@/server/access";
import { auth } from "@/server/auth";
import { prisma } from "@/server/db";
import { addFailure, blockedFor, clearFailures, type LimitKey } from "@/server/login-attempts";

export interface LoginState {
  error?: string;
  /** Sent back so the field keeps what the person typed. Never the password. */
  identifier?: string;
}

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(200),
  password: z.string().min(1).max(200),
});

// Used when no user has the phone number, so the password check still runs and
// takes the same time. ".invalid" addresses can never belong to a real account.
const NO_SUCH_USER = "no-such-user@login.invalid";

function clientIp(h: Headers): string {
  // Set by the hosting platform. The first address is the visitor's.
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

export async function signIn(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const raw = String(formData.get("identifier") ?? "");
  const parsed = loginSchema.safeParse({ identifier: raw, password: formData.get("password") });
  if (!parsed.success) return { error: en.login.errors.missing, identifier: raw };

  const id = parseIdentifier(parsed.data.identifier);
  if (!id) return { error: en.login.errors.badIdentifier, identifier: raw };

  const h = await headers();
  const limits: LimitKey[] = [
    { key: `login:account:${id.kind === "email" ? id.email : id.phone}`, rule: ACCOUNT_RULE },
    { key: `login:ip:${clientIp(h)}`, rule: IP_RULE },
  ];
  const now = Date.now();
  const wait = await blockedFor(limits, now);
  if (wait > 0) return { error: en.login.errors.tooMany(Math.ceil(wait / 60_000)), identifier: raw };

  // Better Auth signs in by email. A phone number is turned into that user's email.
  let email = NO_SUCH_USER;
  if (id.kind === "email") {
    email = id.email;
  } else {
    const user = await prisma.user.findUnique({ where: { phoneNumber: id.phone }, select: { email: true } });
    if (user) email = user.email;
  }

  let userId: string;
  try {
    const result = await auth.api.signInEmail({
      body: { email, password: parsed.data.password, rememberMe: true },
      headers: h,
    });
    userId = result.user.id;
  } catch (error) {
    if (error instanceof APIError && error.statusCode === 401) {
      await addFailure(limits, now);
      return { error: en.login.errors.wrong, identifier: raw };
    }
    console.error("Login failed", error);
    return { error: en.login.errors.unknown, identifier: raw };
  }

  await clearFailures(limits[0].key);
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, name: true, isSuperAdmin: true },
  });
  // redirect() works by throwing, so it stays outside the try/catch above.
  redirect(await landingPathFor(user));
}

export async function signOut(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  redirect("/login");
}
