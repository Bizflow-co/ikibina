// RULES.md §4: profit at the end of the cycle.
//   net profit   = interest received + amande received - bank charges
//   member share = net profit x member's final shares / all final shares
// Round every share down, then give the leftover francs one at a time to the
// largest remainders. Equal remainders: the member listed first goes first (§6).
import { MoneyError, assertNonNegative, mulDivFloor, sumRwf } from "./round";

export interface NetProfitInput {
  interestReceived: number;
  amandeReceived: number;
  bankCharges: number;
}

export function netProfit(input: NetProfitInput): number {
  assertNonNegative(input.interestReceived, "interest received");
  assertNonNegative(input.amandeReceived, "amande received");
  assertNonNegative(input.bankCharges, "bank charges");
  return input.interestReceived + input.amandeReceived - input.bankCharges;
}

export interface ShareHolder<Id> {
  id: Id;
  /** Final shares at the end of the cycle. */
  shares: number;
}

export interface ProfitShare<Id> extends ShareHolder<Id> {
  amount: number;
}

/**
 * Splits net profit by shares. The amounts always add up exactly to netProfit.
 * Order members by membership (oldest first): it decides equal remainders.
 */
export function splitProfit<Id>(
  netProfitAmount: number,
  holders: readonly ShareHolder<Id>[],
): ProfitShare<Id>[] {
  assertNonNegative(netProfitAmount, "net profit");
  holders.forEach((h) => assertNonNegative(h.shares, "shares"));
  const totalShares = sumRwf(
    holders.map((h) => h.shares),
    "shares",
  );

  if (netProfitAmount === 0) return holders.map((h) => ({ ...h, amount: 0 }));
  if (totalShares === 0) {
    throw new MoneyError("cannot split profit: no member has shares");
  }

  const rows = holders.map((h, index) => {
    const { quotient, remainder } = mulDivFloor(netProfitAmount, h.shares, totalShares);
    return { index, amount: quotient, remainder };
  });

  let leftover = netProfitAmount - rows.reduce((s, r) => s + r.amount, 0);
  const byRemainder = [...rows].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  );
  for (const row of byRemainder) {
    if (leftover === 0) break;
    row.amount += 1;
    leftover -= 1;
  }

  return holders.map((h, i) => ({ ...h, amount: rows[i].amount }));
}
