// Development only: adds an invented member to a group and prints an invite link,
// so you can try the "set your password" page before the members page exists (step 5).
//
//   npm run dev:invite -- URUMURI "Test Person" 0789990001
//
// The group's chairman is recorded as the person who added the member.
import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { normaliseRwandaPhone, placeholderEmailForPhone } from "../src/lib/auth/identifier";
import { issueInvite } from "../src/server/invite-core";

loadEnvConfig(process.cwd());

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("This script is for development only.");
  const [code, name, rawPhone] = process.argv.slice(2);
  const phone = rawPhone ? normaliseRwandaPhone(rawPhone) : null;
  if (!code || !name || !phone) {
    throw new Error('Usage: npm run dev:invite -- GROUPCODE "Full Name" 07XXXXXXXX');
  }

  const connectionString = process.env["DATABASE_URL"];
  if (!connectionString) throw new Error("DATABASE_URL is missing in .env");
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

  try {
    const { token, expiresAt } = await prisma.$transaction(async (tx) => {
      const org = await tx.organisation.findUniqueOrThrow({ where: { code: code.toUpperCase() } });
      const chairman = await tx.membership.findFirstOrThrow({
        where: { organisationId: org.id, role: "CHAIRMAN", status: "ACTIVE" },
      });
      const last = await tx.membership.findFirst({
        where: { organisationId: org.id },
        orderBy: { memberNumber: "desc" },
        select: { memberNumber: true },
      });

      const userId = randomUUID();
      await tx.user.create({
        data: { id: userId, name, email: placeholderEmailForPhone(phone), phoneNumber: phone },
      });
      const today = new Date();
      const membership = await tx.membership.create({
        data: {
          organisationId: org.id,
          userId,
          role: "MEMBER",
          memberNumber: (last?.memberNumber ?? 0) + 1,
          joinedOn: new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())),
        },
      });
      await tx.auditLog.create({
        data: {
          organisationId: org.id,
          actorId: chairman.userId,
          action: "membership.create",
          entityType: "Membership",
          entityId: membership.id,
          after: { userId, role: membership.role, memberNumber: membership.memberNumber, note: "dev:invite script" },
        },
      });
      return issueInvite(tx, {
        organisationId: org.id,
        membershipId: membership.id,
        actorId: chairman.userId,
        now: today,
      });
    });

    const base = process.env["BETTER_AUTH_URL"] ?? "http://localhost:3000";
    console.log(`Invite for ${name} (${phone}), works once, until ${expiresAt.toISOString()}:`);
    console.log(`${base}/invite/${token}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
