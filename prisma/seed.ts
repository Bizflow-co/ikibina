// Test data for development. Invented people only, never real names (CLAUDE.md rule 10).
// Emails use example.com and phone.invalid, which can never reach a real person.
//
// - One super admin.
// - Group 1 (URUMURI): the 2025 sample cycle from src/lib/money/__fixtures__, so its
//   pages show the totals in docs/RULES.md (net profit 2,203,764).
// - Group 2 (UMUCYO): a small group that started in November 2026, with pending,
//   rejected and reversed records to look at.
//
// Run on an empty database: npx prisma migrate reset (it runs this seed at the end).
import { randomUUID } from "node:crypto";
import { loadEnvConfig } from "@next/env";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashPassword } from "better-auth/crypto";
import { PrismaClient, type Prisma, type Role } from "../src/generated/prisma/client";
import { memberShares, netProfit, runLoanLedger, splitProfit, sumRwf } from "../src/lib/money";
import {
  MONTHLY_RATE_BP,
  bankCharges,
  sampleMembers,
} from "../src/lib/money/__fixtures__/sample-cycle-2025";

loadEnvConfig(process.cwd());

const connectionString = process.env["DATABASE_URL"];
const seedPassword = process.env["SEED_PASSWORD"];
if (!connectionString) throw new Error("DATABASE_URL is missing in .env");
if (!seedPassword || seedPassword.length < 8) {
  throw new Error("SEED_PASSWORD is missing in .env (at least 8 characters)");
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
type Tx = Prisma.TransactionClient;

/** A date at midnight UTC. month is 1 to 12. */
const day = (year: number, month: number, d: number) => new Date(Date.UTC(year, month - 1, d));

// Expected results from docs/RULES.md. The seed checks the database against them.
const EXPECTED_NET_PROFIT = 2_203_764;
const EXPECTED_PROFIT_SHARES = [424_917, 242_810, 504_095, 551_601, 480_341];
const EXPECTED_LOAN_BALANCES = [550_591, 268_437, 1_638_040, 64_160, 1_982_222];

interface PersonInput {
  name: string;
  email?: string;
  phone: string;
  isSuperAdmin?: boolean;
}

async function createUser(tx: Tx, p: PersonInput, passwordHash: string) {
  const id = randomUUID();
  // Better Auth needs an email. Phone-only people get a hidden placeholder.
  const email = p.email ?? `${p.phone.replace(/\D/g, "")}@phone.invalid`;
  await tx.user.create({
    data: {
      id,
      name: p.name,
      email,
      emailVerified: Boolean(p.email),
      phoneNumber: p.phone,
      phoneNumberVerified: true,
      isSuperAdmin: p.isSuperAdmin ?? false,
    },
  });
  await tx.account.create({
    data: { id: randomUUID(), userId: id, accountId: id, providerId: "credential", password: passwordHash },
  });
  return id;
}

/** Creates a cycle with its 12 periods. */
async function createCycle(tx: Tx, organisationId: string, name: string, startYear: number, startMonth: number) {
  const cycle = await tx.cycle.create({
    data: {
      organisationId,
      name,
      startsOn: day(startYear, startMonth, 1),
      endsOn: new Date(Date.UTC(startYear, startMonth - 1 + 12, 0)),
      openingCash: 0,
    },
  });
  const periods = [];
  for (let i = 0; i < 12; i++) {
    const date = new Date(Date.UTC(startYear, startMonth - 1 + i, 1));
    periods.push(
      await tx.period.create({
        data: {
          organisationId,
          cycleId: cycle.id,
          year: date.getUTCFullYear(),
          month: date.getUTCMonth() + 1,
          startsOn: date,
        },
      }),
    );
  }
  return { cycle, periods };
}

// ─────────────────────────────────────────────────────────────
// Group 1: the 2025 sample cycle
// ─────────────────────────────────────────────────────────────

const GROUP1_PEOPLE: (PersonInput & { role: Role })[] = [
  { name: "Ineza Kalisa", email: "ineza.kalisa@example.com", phone: "+250780000101", role: "CHAIRMAN" },
  { name: "Umutoni Gatete", email: "umutoni.gatete@example.com", phone: "+250780000102", role: "TREASURER" },
  { name: "Nshuti Bizimana", email: "nshuti.bizimana@example.com", phone: "+250780000103", role: "SECRETARY" },
  { name: "Kayitesi Mugenzi", email: "kayitesi.mugenzi@example.com", phone: "+250780000104", role: "MEMBER" },
  { name: "Rukundo Ntwari", phone: "+250780000105", role: "MEMBER" },
];

async function seedGroup1(tx: Tx, passwordHash: string, superAdminId: string) {
  const org = await tx.organisation.create({ data: { code: "URUMURI", name: "Urumuri Savings Group" } });
  const userIds: string[] = [];
  for (const p of GROUP1_PEOPLE) userIds.push(await createUser(tx, p, passwordHash));
  const [chairmanId, treasurerId, secretaryId] = userIds;

  await tx.organisationSettings.create({
    data: {
      organisationId: org.id,
      startsOn: day(2025, 1, 1),
      loanRateBp: MONTHLY_RATE_BP,
      monthlySaving: 50_000,
      lateSavingAmande: 2_000,
      loanAmandeRateBp: 500,
      createdById: chairmanId,
    },
  });

  const { cycle, periods } = await createCycle(tx, org.id, "2025", 2025, 1);

  const memberships = [];
  for (const [i, sample] of sampleMembers.entries()) {
    const m = await tx.membership.create({
      data: {
        organisationId: org.id,
        userId: userIds[i],
        role: GROUP1_PEOPLE[i].role,
        memberNumber: i + 1,
        joinedOn: day(2024, 1, 1),
        openingShares: sample.openingShares,
      },
    });
    memberships.push(m);
    await tx.cycleOpening.create({
      data: { organisationId: org.id, cycleId: cycle.id, membershipId: m.id, shares: sample.openingShares },
    });
  }

  const transactions: Prisma.TransactionCreateManyInput[] = [];
  const penalties: Prisma.PenaltyCreateManyInput[] = [];
  const loanRequests: Prisma.LoanRequestCreateManyInput[] = [];
  const interestCharges: Prisma.InterestChargeCreateManyInput[] = [];

  const confirmed = (periodId: string, occurredOn: Date) => ({
    organisationId: org.id,
    periodId,
    occurredOn,
    status: "CONFIRMED" as const,
    recordedById: secretaryId,
    confirmedById: treasurerId,
    confirmedAt: occurredOn,
  });

  for (const [i, sample] of sampleMembers.entries()) {
    const membershipId = memberships[i].id;
    // Nobody approves their own loan: the treasurer approves the chairman's.
    const approverId = userIds[i] === chairmanId ? treasurerId : chairmanId;

    const ledger = runLoanLedger(
      sample.loans.map((loansOut, m) => ({ loansOut, repayments: sample.repayments[m], rateBp: MONTHLY_RATE_BP })),
    );

    let previousBalance = 0;
    for (let m = 0; m < 12; m++) {
      const periodId = periods[m].id;
      const month = m + 1;

      if (sample.deposits[m] > 0) {
        transactions.push({
          ...confirmed(periodId, day(2025, month, 5)),
          membershipId,
          type: "DEPOSIT",
          amount: sample.deposits[m],
          paymentMethod: "MOBILE_MONEY",
        });
      }
      if (sample.loans[m] > 0) {
        const loanRequestId = randomUUID();
        loanRequests.push({
          id: loanRequestId,
          organisationId: org.id,
          membershipId,
          amount: sample.loans[m],
          status: "PAID_OUT",
          requestedAt: day(2025, month, 2),
          decidedById: approverId,
          decidedAt: day(2025, month, 3),
        });
        transactions.push({
          ...confirmed(periodId, day(2025, month, 8)),
          confirmedById: approverId,
          membershipId,
          type: "LOAN",
          amount: sample.loans[m],
          paymentMethod: "CASH",
          loanRequestId,
        });
      }
      if (sample.repayments[m] > 0) {
        transactions.push({
          ...confirmed(periodId, day(2025, month, 25)),
          membershipId,
          type: "REPAYMENT",
          amount: sample.repayments[m],
          paymentMethod: "MOBILE_MONEY",
        });
      }
      if (sample.amandePaid[m] > 0) {
        // The Excel file only gives amande paid, so here charged = paid (test data only).
        const penaltyId = randomUUID();
        penalties.push({
          id: penaltyId,
          organisationId: org.id,
          periodId,
          membershipId,
          kind: "OTHER",
          amount: sample.amandePaid[m],
          reason: "Sample data: charged amount equals the paid amount",
          createdById: secretaryId,
          createdAt: day(2025, month, 20),
        });
        transactions.push({
          ...confirmed(periodId, day(2025, month, 20)),
          membershipId,
          type: "AMANDE",
          amount: sample.amandePaid[m],
          paymentMethod: "CASH",
          penaltyId,
        });
      }

      const r = ledger.months[m];
      interestCharges.push({
        organisationId: org.id,
        periodId,
        membershipId,
        rateBp: MONTHLY_RATE_BP,
        openingBalance: previousBalance,
        loansOut: r.loansOut,
        base: r.base,
        interest: r.interest,
        repayments: r.repayment,
        interestPaid: r.interestPaid,
        principalPaid: r.principalPaid,
        closingBalance: r.balance,
        interestOwed: r.interestOwed,
        createdAt: day(2025, month + 1, 1),
      });
      previousBalance = r.balance;
    }
  }

  for (let m = 0; m < 12; m++) {
    if (bankCharges[m] > 0) {
      transactions.push({
        ...confirmed(periods[m].id, day(2025, m + 1, 28)),
        type: "BANK_CHARGE",
        amount: bankCharges[m],
        paymentMethod: "BANK",
      });
    }
  }

  await tx.loanRequest.createMany({ data: loanRequests });
  await tx.penalty.createMany({ data: penalties });
  await tx.transaction.createMany({ data: transactions });
  await tx.interestCharge.createMany({ data: interestCharges });

  // All 12 months are closed. The cycle stays open: profit is shared in step 7.
  for (const p of periods) {
    await tx.period.update({
      where: { id: p.id },
      data: { status: "CLOSED", closedById: treasurerId, closedAt: day(p.year, p.month + 1, 1) },
    });
  }

  await tx.subscription.create({
    data: {
      organisationId: org.id,
      planId: (await tx.plan.findUniqueOrThrow({ where: { code: "STANDARD" } })).id,
      startsOn: day(2025, 1, 1),
      recordedById: superAdminId,
    },
  });
  await tx.auditLog.create({
    data: {
      organisationId: org.id,
      actorId: superAdminId,
      action: "organisation.seed",
      entityType: "Organisation",
      entityId: org.id,
      after: { code: org.code, name: org.name, note: "Created by the development seed" },
    },
  });

  return { org, cycle, userIds };
}

// ─────────────────────────────────────────────────────────────
// Group 2: a small new group
// ─────────────────────────────────────────────────────────────

async function seedGroup2(tx: Tx, passwordHash: string, superAdminId: string, sharedUserId: string) {
  const org = await tx.organisation.create({ data: { code: "UMUCYO", name: "Umucyo Savings Group" } });
  const chairmanId = await createUser(tx, { name: "Irakoze Kamanzi", phone: "+250780000201" }, passwordHash);
  const secretaryId = await createUser(tx, { name: "Uwera Ishimwe", phone: "+250780000202" }, passwordHash);
  const memberId = await createUser(
    tx,
    { name: "Tuyishime Iradukunda", email: "tuyishime.iradukunda@example.com", phone: "+250780000203" },
    passwordHash,
  );
  // Kayitesi Mugenzi is a MEMBER in group 1 and the TREASURER here: one user, two roles.
  const treasurerId = sharedUserId;

  await tx.organisationSettings.create({
    data: {
      organisationId: org.id,
      startsOn: day(2026, 11, 1),
      loanRateBp: 500,
      monthlySaving: 20_000,
      lateSavingAmande: 1_000,
      loanAmandeRateBp: 500,
      createdById: chairmanId,
    },
  });

  const { cycle, periods } = await createCycle(tx, org.id, "2026-2027", 2026, 11);
  const [nov, dec] = periods;

  const people: [string, Role, number][] = [
    [chairmanId, "CHAIRMAN", 0],
    [treasurerId, "TREASURER", 60_000],
    [secretaryId, "SECRETARY", 40_000],
    [memberId, "MEMBER", 0],
  ];
  const ms = [];
  for (const [i, [userId, role, openingShares]] of people.entries()) {
    const m = await tx.membership.create({
      data: { organisationId: org.id, userId, role, memberNumber: i + 1, joinedOn: day(2026, 11, 1), openingShares },
    });
    ms.push(m);
    await tx.cycleOpening.create({
      data: { organisationId: org.id, cycleId: cycle.id, membershipId: m.id, shares: openingShares },
    });
  }

  const base = { organisationId: org.id, recordedById: secretaryId };
  const ok = { status: "CONFIRMED" as const, confirmedById: treasurerId };

  // November: everyone saved 20,000. Closed, no loans, so interest is 0.
  await tx.transaction.createMany({
    data: ms.map((m) => ({
      ...base,
      ...ok,
      periodId: nov.id,
      membershipId: m.id,
      type: "DEPOSIT" as const,
      amount: 20_000,
      paymentMethod: "MOBILE_MONEY" as const,
      occurredOn: day(2026, 11, 5),
      confirmedAt: day(2026, 11, 5),
    })),
  });
  await tx.interestCharge.createMany({
    data: ms.map((m) => ({
      organisationId: org.id,
      periodId: nov.id,
      membershipId: m.id,
      rateBp: 500,
      openingBalance: 0,
      loansOut: 0,
      base: 0,
      interest: 0,
      repayments: 0,
      interestPaid: 0,
      principalPaid: 0,
      closingBalance: 0,
      interestOwed: 0,
    })),
  });
  await tx.period.update({
    where: { id: nov.id },
    data: { status: "CLOSED", closedById: treasurerId, closedAt: day(2026, 12, 1) },
  });

  // December (open): a mix of states.
  const decDeposit = (membershipId: string, amount: number, extra: Partial<Prisma.TransactionCreateManyInput>) => ({
    ...base,
    periodId: dec.id,
    membershipId,
    type: "DEPOSIT" as const,
    amount,
    paymentMethod: "MOBILE_MONEY" as const,
    occurredOn: day(2026, 12, 5),
    ...extra,
  });
  await tx.transaction.createMany({
    data: [
      decDeposit(ms[0].id, 20_000, { ...ok, confirmedAt: day(2026, 12, 5) }),
      decDeposit(ms[1].id, 20_000, { ...ok, confirmedAt: day(2026, 12, 5) }),
      // Recorded by the member, waiting for the treasurer.
      decDeposit(ms[3].id, 20_000, { recordedById: memberId, reference: "MM-TEST-0001" }),
      // Rejected: the payment was not found.
      decDeposit(ms[2].id, 25_000, {
        status: "REJECTED",
        rejectedReason: "Payment not found on the mobile money statement",
      }),
    ],
  });

  // A deposit typed wrong (30,000 instead of 20,000), reversed, then recorded again.
  const wrongId = randomUUID();
  await tx.transaction.create({
    data: decDeposit(ms[2].id, 30_000, { id: wrongId, ...ok, confirmedAt: day(2026, 12, 6) }),
  });
  await tx.transaction.create({
    data: decDeposit(ms[2].id, 30_000, {
      ...ok,
      confirmedAt: day(2026, 12, 7),
      reversesId: wrongId,
      note: "Reversal: wrong amount",
    }),
  });
  await tx.transaction.create({
    data: decDeposit(ms[2].id, 20_000, { ...ok, confirmedAt: day(2026, 12, 7), note: "Correct amount" }),
  });

  await tx.loanRequest.create({
    data: { organisationId: org.id, membershipId: ms[3].id, amount: 50_000, purpose: "School fees" },
  });

  await tx.subscription.create({
    data: {
      organisationId: org.id,
      planId: (await tx.plan.findUniqueOrThrow({ where: { code: "FREE" } })).id,
      startsOn: day(2026, 11, 1),
      recordedById: superAdminId,
    },
  });
  await tx.auditLog.create({
    data: {
      organisationId: org.id,
      actorId: superAdminId,
      action: "organisation.seed",
      entityType: "Organisation",
      entityId: org.id,
      after: { code: org.code, name: org.name, note: "Created by the development seed" },
    },
  });
}

// ─────────────────────────────────────────────────────────────
// Check: read group 1 back from the database and compare with RULES.md
// ─────────────────────────────────────────────────────────────

async function checkGroup1(organisationId: string, cycleId: string) {
  const memberships = await prisma.membership.findMany({
    where: { organisationId },
    orderBy: { memberNumber: "asc" },
    include: { cycleOpenings: { where: { cycleId } } },
  });
  const txs = await prisma.transaction.findMany({
    where: { organisationId, period: { cycleId }, status: "CONFIRMED", reversesId: null, reversedBy: { is: null } },
    include: { period: true },
  });
  const sum = (filter: (t: (typeof txs)[number]) => boolean, label: string) =>
    sumRwf(txs.filter(filter).map((t) => t.amount), label);

  let interestReceived = 0;
  const holders = memberships.map((m, i) => {
    const mine = txs.filter((t) => t.membershipId === m.id);
    const months = Array.from({ length: 12 }, (_, k) => ({
      loansOut: sumRwf(mine.filter((t) => t.type === "LOAN" && t.period.month === k + 1).map((t) => t.amount), "loans"),
      repayments: sumRwf(
        mine.filter((t) => t.type === "REPAYMENT" && t.period.month === k + 1).map((t) => t.amount),
        "repayments",
      ),
      rateBp: MONTHLY_RATE_BP,
    }));
    const ledger = runLoanLedger(months);
    interestReceived += ledger.totals.interestPaid;
    if (ledger.totals.balance !== EXPECTED_LOAN_BALANCES[i]) {
      throw new Error(`Member ${i + 1} loan balance ${ledger.totals.balance}, expected ${EXPECTED_LOAN_BALANCES[i]}`);
    }
    const opening = m.cycleOpenings[0]?.shares ?? 0;
    return { id: m.id, shares: memberShares(opening, mine.filter((t) => t.type === "DEPOSIT")) };
  });

  const net = netProfit({
    interestReceived,
    amandeReceived: sum((t) => t.type === "AMANDE", "amande"),
    bankCharges: sum((t) => t.type === "BANK_CHARGE", "bank charges"),
  });
  if (net !== EXPECTED_NET_PROFIT) throw new Error(`Net profit ${net}, expected ${EXPECTED_NET_PROFIT}`);
  const shares = splitProfit(net, holders).map((s) => s.amount);
  if (shares.join() !== EXPECTED_PROFIT_SHARES.join()) {
    throw new Error(`Profit shares ${shares.join()}, expected ${EXPECTED_PROFIT_SHARES.join()}`);
  }
  return net;
}

async function main() {
  if ((await prisma.organisation.count()) > 0) {
    throw new Error("The database already has data. To start again run: npx prisma migrate reset");
  }
  const passwordHash = await hashPassword(seedPassword!);

  const result = await prisma.$transaction(
    async (tx) => {
      await tx.plan.createMany({
        // Placeholder plans and prices, recorded by hand. Change them in step 10.
        data: [
          { code: "FREE", name: "Free", pricePerMonth: 0, maxMembers: 10 },
          { code: "STANDARD", name: "Standard", pricePerMonth: 10_000, maxMembers: 30 },
          { code: "PLUS", name: "Plus", pricePerMonth: 25_000, maxMembers: null },
        ],
      });
      const superAdminId = await createUser(
        tx,
        { name: "Site Admin", email: "admin@example.com", phone: "+250780000001", isSuperAdmin: true },
        passwordHash,
      );
      const g1 = await seedGroup1(tx, passwordHash, superAdminId);
      await seedGroup2(tx, passwordHash, superAdminId, g1.userIds[3]);
      return g1;
    },
    { timeout: 120_000, maxWait: 20_000 },
  );

  const net = await checkGroup1(result.org.id, result.cycle.id);
  console.log(`Seed done. Group URUMURI net profit: ${net.toLocaleString("en-US")} RWF (matches docs/RULES.md).`);
  console.log("Log in with any seeded email or phone and the SEED_PASSWORD from .env.");
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
