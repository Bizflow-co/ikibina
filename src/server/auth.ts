// Better Auth: passwords and sessions.
//
// There is no public /api/auth route. Login, logout and invites go through our own
// server actions (src/server/login.ts, src/server/invites.ts), which call auth.api
// directly. So nobody can reach Better Auth's sign-up or other endpoints from outside.
import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/server/db";

export const MIN_PASSWORD_LENGTH = 8;

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql", transaction: true }),
  emailAndPassword: {
    enabled: true,
    // No open sign-up: an admin adds a member and shares an invite link.
    disableSignUp: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // renewed at most once a day
  },
  // Wrong passwords are limited in src/server/login-attempts.ts, because these
  // limits only cover the public route, which we do not use.
  rateLimit: { enabled: false },
  // nextCookies lets auth.api set the session cookie from a server action. It must be last.
  plugins: [nextCookies()],
});
