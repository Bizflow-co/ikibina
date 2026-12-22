// Inputs for the sample cycle (January to December 2025), copied from the
// group's Excel file (reference/IKIMINA.COM.xlsx). Anonymous: Member 1 to Member 5.
// Only inputs live here. The expected results are in money.test.ts.
//
// Every array has 12 entries: index 0 is January, index 11 is December.
// Amounts are whole RWF.

/** Months with no value in Excel are 0. */
type Year = readonly [
  number, number, number, number, number, number,
  number, number, number, number, number, number,
];

export interface SampleMember {
  id: string;
  /** Shares carried over from 2024 (sheet "BGI STATUS SUMMARY", row "2024 bala/cd"). */
  openingShares: number;
  /** Confirmed deposits per month (sheet "BGI STATUS SUMMARY", column "Deposit"). */
  deposits: Year;
  /** New loans per month (sheet "BGI LOAN SUMMARY", column "Loan received"). */
  loans: Year;
  /** Repayments per month (sheet "BGI LOAN SUMMARY", column "Amount Paid"). */
  repayments: Year;
  /** Amande actually paid per month (sheet "Amande", column "PAID"). */
  amandePaid: Year;
}

export const MONTHLY_RATE_BP = 500; // 5%

export const sampleMembers: readonly SampleMember[] = [
  {
    id: "M1",
    openingShares: 440_000,
    deposits:   [40_000, 40_000, 40_000, 40_000, 40_000, 40_000, 40_000, 40_000, 45_000, 0, 0, 0],
    loans:      [0, 250_000, 0, 300_000, 0, 0, 550_000, 400_000, 0, 1_000_000, 0, 0],
    repayments: [0, 95_000, 151_300, 0, 100_000, 271_228, 227_500, 0, 826_875, 550_000, 0, 0],
    amandePaid: [0, 0, 5_000, 16_250, 1_522, 0, 0, 39_978, 0, 0, 0, 0],
  },
  {
    id: "M2",
    openingShares: 140_000,
    deposits:   [40_000, 20_000, 50_000, 30_000, 40_000, 40_000, 20_000, 20_000, 30_000, 30_000, 0, 0],
    loans:      [0, 0, 0, 800_000, 0, 0, 800_000, 0, 0, 0, 0, 0],
    repayments: [0, 0, 0, 306_666, 294_333, 280_000, 0, 660_000, 0, 0, 0, 0],
    amandePaid: [0, 0, 0, 0, 0, 0, 42_000, 2_000, 0, 0, 0, 0],
  },
  {
    id: "M3",
    openingShares: 440_000,
    deposits:   [50_000, 50_000, 50_000, 50_000, 50_000, 55_000, 50_000, 50_000, 60_000, 50_000, 0, 0],
    loans:      [1_100_000, 0, 0, 0, 0, 1_400_000, 0, 0, 2_300_000, 0, 0, 0],
    repayments: [0, 0, 1_273_388, 0, 0, 0, 0, 1_620_675, 1_000_000, 0, 0, 0],
    amandePaid: [55_000, 57_750, 65_308, 0, 0, 70_000, 73_500, 0, 0, 0, 0, 0],
  },
  {
    id: "M4",
    openingShares: 440_000,
    deposits:   [50_000, 50_000, 50_000, 50_000, 50_000, 100_000, 50_000, 50_000, 55_000, 50_000, 50_000, 0],
    loans:      [100_000, 0, 0, 0, 0, 0, 600_000, 0, 460_000, 300_000, 0, 0],
    repayments: [105_000, 0, 0, 0, 0, 0, 230_000, 220_000, 231_000, 300_000, 464_000, 0],
    amandePaid: [0, 0, 5_000, 0, 0, 0, 2_000, 0, 0, 0, 0, 0],
  },
  {
    id: "M5",
    openingShares: 440_000,
    deposits:   [50_000, 50_000, 50_000, 50_000, 50_000, 60_000, 50_000, 50_000, 60_000, 0, 0, 0],
    loans:      [1_070_000, 0, 1_000_000, 0, 0, 1_500_000, 0, 300_000, 1_000_000, 0, 0, 0],
    repayments: [0, 914_000, 0, 0, 1_481_760, 585_000, 0, 756_500, 0, 0, 0, 0],
    amandePaid: [0, 0, 0, 0, 191_700, 2_000, 51_500, 0, 0, 0, 0, 0],
  },
];

/** Bank charges per month (sheet "Bank", column "Bank charges"). */
export const bankCharges: Year = [0, 500, 300, 800, 500, 1_100, 800, 1_000, 11_300, 1_444, 354, 0];
