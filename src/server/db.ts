// One Prisma client for the whole server.
import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

function createClient() {
  const connectionString = process.env["DATABASE_URL"];
  if (!connectionString) throw new Error("DATABASE_URL is missing in .env");
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    // The database is far away and sleeps when idle, so the first query can be slow.
    // A transaction that runs out of time is rolled back in full, never half saved.
    transactionOptions: { maxWait: 10_000, timeout: 20_000 },
  });
}

// In development Next.js reloads files often. Keeping the client on globalThis
// stops each reload from opening new database connections.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
