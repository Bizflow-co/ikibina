# Ikibina.com: build steps

How to use this file:
1. Do one step at a time, in order. Start a new chat for each step.
2. Copy the text in the box and paste it into Claude in VS Code.
3. Read the plan it shows you. Say OK only when you understand it.
4. Do the "Check it yourself" part. Then commit with Git, and go to the next step.

If something breaks, paste the full error and write: `Find the cause first and explain it. Then fix only that.`

---

## Step 0: Put the files in place

Do this part yourself:
1. Create the project:
   `npx create-next-app@latest ikibina --ts --app --eslint --no-tailwind --src-dir --import-alias "@/*"`
2. Unzip `ikibina.com-project.zip` into a new folder, `ikibina/design-export`.
3. Save this file as `ikibina/docs/BUILD-STEPS.md`.
4. Open the `ikibina` folder in VS Code, start Claude, and paste this:

```
Do step 0 only, from docs/BUILD-STEPS.md. Do not build any pages.
- Move the 9 .html pages from design-export/ to design/. In each one, remove only the script tag
  that loads _runtime/open-from-disk.js. Change nothing else.
- Move everything in design-export/uploads/ to reference/.
- Add reference/, design-export/ and .env to .gitignore.
- Create CLAUDE.md from "File A" and docs/RULES.md from "File B" at the end of
  docs/BUILD-STEPS.md. Copy them word for word. If CLAUDE.md already exists, replace it.
- Check that design/ has 9 pages and reference/ has IKIMINA.COM.xlsx. Then tell me I can
  delete design-export/ myself.
```
**Check it yourself:** you can see `CLAUDE.md`, `docs/RULES.md`, `design/` and `reference/`. Then start a new chat for Step 1.

## Step 1: Project base

```
Do step 1 only. Read CLAUDE.md and docs/RULES.md first, then show me a plan.
- Check the Next.js setup and create the folders from CLAUDE.md.
- Install Prisma, Better Auth, Zod, Vitest and Chart.js.
- Help me connect PostgreSQL. Ask me if I want it on my computer or online.
- Make .env.example, and make sure .gitignore has .env and reference/.
- Add the scripts: typecheck, lint, test, build, db:migrate, db:seed.
Do not build any pages yet.
```
**Check it yourself:** `npm run dev` opens a page with no errors.

## Step 2: Money calculations

```
Do step 2 only. Build src/lib/money from docs/RULES.md: shares, monthly loan interest,
repayment split, profit share and cash balance. Pure functions, no database.
Write the tests first, using the "Test numbers" table. Read the inputs from the Excel file in
reference/ and save them in an anonymous test file (Member 1 to Member 5).
Also test: zero balance, negative balance, no deposits, and shares adding up to the exact total.
Never change an expected number to make a test pass. If one does not match, stop and show me.
```
**Check it yourself:** `npm test` passes, and the net profit test says 2,203,764.

## Step 3: Database

```
Do step 3 only. Design the Prisma schema. Show it to me and explain each table before you migrate.
Tables: User, Organisation, OrganisationSettings, Membership, Cycle, Period, Transaction,
InterestCharge, Penalty, LoanRequest, ProfitShare, Invite, Plan, Subscription, AuditLog,
plus the tables Better Auth needs.
- One user can be in many groups, with a different role in each. Role is on Membership:
  CHAIRMAN, TREASURER, SECRETARY, MEMBER. Super admin is on User.
- Chairman and Treasurer are the Organisation Admins.
- Membership has the opening share balance.
- Transaction: type (DEPOSIT, LOAN, REPAYMENT, AMANDE, BANK_CHARGE, PAYOUT), amount, status
  (PENDING, CONFIRMED, REJECTED), payment method, date, period, member, recordedBy, confirmedBy,
  and a link to the transaction it reverses.
- Settings have a start period, so new rules never change old periods.
- Add unique rules and indexes, always starting from the organisation.
Then write a seed: one super admin and two groups of invented people. Give the first group the
test numbers from step 2, so its pages show the totals in docs/RULES.md.
```
**Check it yourself:** run `npx prisma studio` and look at the tables.

## Step 4: Login and permissions

```
Do step 4 only. Read design/login.html for the look.
- Login with phone number or email, and a password. No open sign-up: an admin adds a member and
  gets a one-time invite link to share. The member opens it and sets a password.
- Limit repeated wrong passwords.
- In src/server, write the helpers requireUser, requireMembership(code) and requireRole.
  Every query and action must use them.
- After login: super admin goes to /admin, group admins to /org/[code], members to /my/[code].
  People in several groups choose one at /orgs.
- Test that a member cannot open another member's data, that an admin of group A cannot open
  group B, and that the super admin cannot open member transactions.
```
**Check it yourself:** log in as a member and type another group's address. You must be refused.

## Step 5: Layout, members and savings

```
Do step 5 only. Read design/dashboard.html, design/members.html and design/transactions.html.
- Build the shared layout and components with the design's colours, sidebar and font.
  Make the sidebar a menu on phones.
- Members page: list, details, add, edit, deactivate. Never delete a member who has records.
- Transactions page: search, filters, sorting, pages, detail view and "New transaction" for
  deposits and bank charges. Add confirm, reject and reverse.
- A saving that a member records stays PENDING until the Treasurer confirms it. Pending money
  is never counted in totals.
- Stop double clicks from saving the same record twice.
```
**Check it yourself:** add a deposit, reverse it, and see the total go back.

## Step 6: Loans and amande

Answer the questions in `docs/RULES.md` first.

```
Do step 6 only. Read my answers in docs/RULES.md. If one is empty, stop and ask me.
- Loans page: loan request, approve or reject, pay out, repayment, balance per member, history.
- Nobody can approve their own loan. Check the loan limit and the cash available.
- Interest and amande use src/lib/money and the settings for that period.
- Show clearly: principal owed, interest owed, interest paid, amande owed and amande paid.
```
**Check it yourself:** the first group's loan balances match the table in `docs/RULES.md`.

## Step 7: Closing a period and sharing profit

```
Do step 7 only.
- Close period: show a preview first (missing deposits, pending records, interest, amande, cash).
  Do not allow closing with pending records. Then lock the period.
- Closing twice must not charge interest twice. Test this.
- Reopen: Organisation Admin only, only the latest closed period, reason required, saved in the audit log.
- Close cycle: preview each member's profit, deductions and payout, then confirm. Start the next
  cycle with the right opening balances.
```
**Check it yourself:** the preview for the first group shows 2,203,764 net profit.

## Step 8: Dashboards

```
Do step 8 only. Read design/dashboard.html, design/member.html and the list of design mistakes in
docs/RULES.md.
- Group overview: cards, charts, member summary and recent activity, all from the database.
- Member pages: my overview, savings, loans, and buttons to record a saving or request a loan.
- Use the correct labels. "Interest owed" and "interest paid" must never be mixed up.
- Every total must come from the same functions, so two pages never show different numbers.
```
**Check it yourself:** compare the numbers with `docs/RULES.md`.

## Step 9: Settings and reports

```
Do step 9 only. Read design/settings.html.
- Settings: general, finance rules, periods, roles, my account. New finance rules start from the
  next period. A group must always keep at least one admin.
- Danger zone: allow archiving a group. Do not build permanent delete or "reset period".
- Reports: member statement, loan report, profit share, bank reconciliation. PDF and Excel export.
- Hide the SMS, email and two-factor options for now, and list them in docs/LATER.md.
```
**Check it yourself:** open a member's PDF and compare it with the screen.

## Step 10: Super admin and public page

```
Do step 10 only. Read design/superadmin.html, design/organizations.html and design/index.html.
- /admin: groups, plans, status, totals and an activity log. No member-level data.
- /orgs: the user's groups, and create a group.
- /: the public page. Follow "Public page" in CLAUDE.md, and link only to pages that exist.
- Plans: record the plan by hand and apply its member limit. No online payment yet.
```
**Check it yourself:** open the public page on your phone.

## Step 11: Check everything and go online

```
Do step 11 only. First check, do not change code yet:
- Go through every server action and query. List any that miss a login, group or role check.
- Look for floats used for money, missing audit logs, and secrets in the code.
- Run all tests, type check, lint and build.
Show me the problems, most serious first. Fix them after I say OK.
Then help me go online step by step: hosting, database, domain, daily backups and error alerts.
Test restoring a backup before we use real data.
```
**Check it yourself:** use the app beside Excel for one full month with one group. Move over only when both agree.

---

# Files for Step 0

## File A: `CLAUDE.md`

~~~~markdown
# Ikibina.com

Web app for Rwandan savings groups (ikimina). A group records members' savings, loans,
interest and amande (penalties), then shares the profit at the end of the cycle.
This app keeps records. It never holds or moves real money.

Read before working:
- `docs/RULES.md`: money rules and the test numbers. It wins over the design.
- `docs/BUILD-STEPS.md`: the build order. Do only the step I ask for.
- `design/*.html`: how each page must look. Its numbers are sample data, some are wrong.
- `AGENTS.md`, if it exists.

## About me
I know React and Node.js. I am still learning Next.js. When you use a Next.js idea for the
first time, explain it in two or three simple sentences. Use simple English.

## Stack
- Next.js App Router, TypeScript strict, `src/` folder. Never use the `pages/` router.
- PostgreSQL with Prisma. Login with Better Auth. Input checks with Zod. Tests with Vitest.
- Plain CSS: design colours as CSS variables in `globals.css`, CSS Modules per component. No Tailwind.
- Charts: Chart.js, as in the design.
- Use current stable versions and follow the docs for the version installed, not memory.
- Ask me before adding any other library.

## Folders
- `src/app`: routes only, thin files
- `src/components`: shared UI (Sidebar, StatCard, DataTable, Badge, Modal, Toast)
- `src/lib/money`: pure calculation functions, no database, fully tested
- `src/server`: database queries, permission checks, server actions

## Design file to route
| Design | Route |
|---|---|
| index.html | `/` |
| login.html | `/login` (real login, not the demo role picker) |
| dashboard.html | `/org/[code]`, `/org/[code]/loans`, `/org/[code]/reports` |
| members.html | `/org/[code]/members` |
| transactions.html | `/org/[code]/transactions` |
| settings.html | `/org/[code]/settings` |
| organizations.html | `/orgs` (only the groups the user belongs to) |
| member.html | `/my/[code]` and its savings, loans and reports pages |
| superadmin.html | `/admin` |

## Rules you must never break
1. Money is a whole number of RWF (`Int`). Never floats. Rates are basis points (500 = 5%).
2. All money calculations live in `src/lib/money` and run on the server.
3. Every query and server action checks login, group membership and role on the server.
   Hiding a button is not security. Always filter by organisation.
4. A confirmed transaction is never edited or deleted. Fix it with a reversal plus a new record.
5. A closed period is locked. Only an Organisation Admin can reopen it, with a written reason.
6. Every change to money, roles or settings writes an audit log row: who, when, before, after.
7. Changes that belong together run in one database transaction.
8. The super admin sees groups, plans and totals, never one member's records.
9. Never store secrets in code. Never commit `.env` or `reference/`.
10. Test data uses invented people only, never the real names in the design or Excel file.

## Public page
Do not publish the design's testimonials, "Trusted by" names, 99.9% claim or group figures.
Leave those sections out until I give you real ones with permission.

## How to work
- Start each step by reading the files it names, then show a short plan and wait for my OK.
- If a rule is unclear or missing, ask. Never guess a money rule.
- Pages work at 360px wide: most members use phones.
- Use real `<button>`, `<a>` and `<label>`. Show loading, empty and error states.
- Put UI text in `src/messages/en.ts`, so Kinyarwanda can be added later.
- Before saying a step is done, run type check, lint, tests and build, and tell me the results.
~~~~

## File B: `docs/RULES.md`

~~~~markdown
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
   Answer:
2. **Interest on unpaid interest.** Excel does this. Does the group agree?
   Answer:
3. **Profit split.** The final report uses each member's shares at the end of the year, so someone who saves late gets the same as someone who saved early. Is that what you want?
   Answer:
4. **Social fund.** The design takes 2,000 RWF each period. The final report takes 50,000 once, from four of the five members. Which one, and who pays?
   Answer:
5. **Unpaid loans at year end.** Do they carry over to the next cycle, or come off the member's profit?
   Answer:
6. **Loan limit.** The design says 3 times a member's shares. Correct? Who approves a loan?
   Answer:
7. **Bank difference.** The Bank sheet has 13,217,947 in repayments and the loan sheet has 12,944,225. What is the 273,722 difference? Do not hide it in the app.
   Answer:
~~~~
