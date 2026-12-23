# Money rules

Taken from the group's Excel file (`reference/IKIMINA.COM.xlsx`). Where the design disagrees, this file wins.

## Words
- **Shares**: a member's total savings, including the opening balance.
- **Period**: one month. **Cycle**: one year of periods. The sample cycle is January to December 2025, with opening balances from 2024.
- **Amande**: a penalty. **Inyungu**: interest or profit.

## 1. Savings
shares = opening balance + all confirmed deposits.
The opening balance is already inside the total, so never add it again.

## 2. Loan interest
Each member has one running loan balance. For each month:

    base     = previous balance + new loans this month
    interest = round(base x 5%), or 0 when base is 0 or less
    balance  = base + interest - repayments this month

Unpaid interest stays in the balance, so next month it earns interest too. A negative balance is a credit.
Round to the nearest franc, with half going up. A repayment pays interest first, then principal.

## 3. Amande
- Late savings: a fixed amount (mostly 2,000 RWF in the Excel file; 5,000 in March).
- Loan: see question 1 below.
- Charged and paid are two different amounts. Only paid amande counts as profit.

## 4. Profit at the end of the cycle

    net profit   = interest received + amande received - bank charges
    member share = net profit x member's final shares / all final shares

Round every share down, then give the leftover francs one at a time to the largest remainders.
The shares must add up exactly to the net profit. Deductions, such as the social fund, are listed separately and taken off after.

The Excel file also splits interest month by month. That gives different answers, because it counts interest nobody has paid yet.
Show it only as "estimated profit", never as the final payout.

## 5. Cash
Cash in = savings + amande received + loan repayments. Cash out = loans + bank charges.
Repayments already include interest, so do not add interest again. A profit payout is also cash out.

## 6. Decisions made while building
- **Equal remainders.** When two members have exactly the same remainder in the profit split, the member listed first (oldest membership) gets the leftover franc first.
- **Negative net profit.** If net profit is below zero, the app does not split it. It shows an error and an admin decides by hand.
- **Opening cash.** The cash balance starts from an opening cash amount (for example, cash carried over from the last cycle). It is 0 unless the group enters one.
- **Negative interest.** When the base is 0 or less, interest is 0. Excel sometimes charges a fraction of a franc below zero; the app does not.
- **Who confirms.** Only the Treasurer confirms or rejects a pending record.
- **Records by admins.** A record the Treasurer makes counts at once (confirmed). A record by anyone else, the Chairman included, waits as pending for the Treasurer. A saving a member records is always pending.
- **Reversing.** The Chairman or the Treasurer may reverse a confirmed record, with a written reason saved in the audit log. The reversal goes in the same period as the record, so that period must be open.
- **Group settings (2026-12-23).** Each group sets its own money rules in Settings: monthly saving, loan interest rate, late-saving amande (RWF) and loan amande rate (basis points; 0 = no loan amande). The Chairman or the Treasurer may change them. A change applies from the next period, so months already started keep their rule and past interest and amande never change. Every change writes an audit row with before and after.
- **Loan approval (2026-12-23).** A loan needs the Chairman's and the Treasurer's approval. Nobody approves their own loan. When the Chairman or the Treasurer borrows, the other one records the board's decision with a required note. No loan limit: the app only refuses a payout bigger than the cash available.
- **Counted records.** Totals count only confirmed records that are not a reversal and have not been reversed.

## Test numbers
`src/lib/money` must give exactly these. Inputs are in the Excel file: deposits in sheet "BGI STATUS SUMMARY",
loans and repayments in "BGI LOAN SUMMARY". Copy them into an anonymous test file (Member 1 to Member 5).
They can differ from Excel by a few francs, because Excel keeps decimals.

| | M1 | M2 | M3 | M4 | M5 | Total |
|---|---|---|---|---|---|---|
| Final shares | 805,000 | 460,000 | 955,000 | 1,045,000 | 910,000 | 4,175,000 |
| Loans issued | 2,500,000 | 1,600,000 | 4,800,000 | 1,460,000 | 4,870,000 | 15,230,000 |
| Repaid | 2,221,903 | 1,540,999 | 3,894,063 | 1,550,000 | 3,737,260 | 12,944,225 |
| Interest charged | 272,494 | 209,436 | 732,103 | 154,160 | 849,482 | 2,217,675 |
| Interest not yet paid | 51,189 | 47,593 | 223,040 | 3,055 | 351,444 | 676,321 |
| Loan balance, December | 550,591 | 268,437 | 1,638,040 | 64,160 | 1,982,222 | 4,503,450 |
| Final profit share | 424,917 | 242,810 | 504,095 | 551,601 | 480,341 | 2,203,764 |

Net profit: 1,541,354 interest received + 680,508 amande received - 18,098 bank charges = 2,203,764.

## Mistakes in the design: do not copy
- "Outstanding 12,944,225" is really the total repaid. The balance owed is about 4,503,450.
- "Interest paid 676,319" is really interest **not yet** paid.
- "Net profit 2,217,672" is all interest charged, before unpaid interest, amande and bank charges.
- Member savings of 1,395,000 count the 440,000 opening balance twice. The right figure is 955,000.
- "Total cash in" counts interest twice.
- Periods are labelled 2024. They are 2025.
- "All transactions" shows a role called Super Admin. That page belongs to the Organisation Admin.

## Questions for the group (answer before step 6)
Write the answer under each one.

1. **Loan amande.** In Excel, a month with no repayment usually gets a penalty about equal to that month's interest (5% of the balance). The design says 2%. Which one?
   Answer: 5% of the balance, as in Excel. Exact rule (2026-12-23): in a month where the member owes a loan (balance above 0 at the start of the month) and repays nothing, loan amande = round(5% x that month's base), the same base as interest. The month a new loan is paid out has no loan amande. Charged and paid are kept apart; only paid amande is profit.
2. **Interest on unpaid interest.** Excel does this. Does the group agree?
   Answer: Yes, like Excel. Unpaid interest stays in the balance and earns interest the next month (section 2).
3. **Profit split.** The final report uses each member's shares at the end of the year, so someone who saves late gets the same as someone who saved early. Is that what you want?
   Answer: Yes. Profit is shared by each member's final shares at the end of the cycle (section 4).
4. **Social fund.** The design takes 2,000 RWF each period. The final report takes 50,000 once, from four of the five members. Which one, and who pays?
   Answer: No social fund. The app does not take one.
5. **Unpaid loans at year end.** Do they carry over to the next cycle, or come off the member's profit?
   Answer: Taken from profit. At cycle close, what the member still owes (principal and interest) comes off their profit share, then off their savings. If debt is still left after that, it becomes the member's opening loan balance in the next cycle (CycleOpening.loanBalance). Like any loan balance, it then earns the monthly interest (section 2).
6. **Loan limit.** The design says 3 times a member's shares. Correct? Who approves a loan?
   Answer: No fixed limit. The app does not block a loan because of the member's savings. The approval screen shows the member's savings, current loan balance and the group's cash. The app only blocks a loan bigger than the cash available. A loan needs two approvals: the Chairman AND the Treasurer. Nobody approves their own loan. When the Chairman or the Treasurer borrows, the board decides: the other admin records the board's decision, with a required note (for example the meeting date and who agreed), saved in the audit log.
7. **Bank difference.** The Bank sheet has 13,217,947 in repayments and the loan sheet has 12,944,225. What is the 273,722 difference? Do not hide it in the app.
   Answer: Not known yet. The app shows the difference as an unexplained bank difference; it never hides or adjusts it.
