# Ikibina.com

Web app for Rwandan savings groups (ikimina). A group records members' savings, loans,
interest and amande (penalties), then shares the profit at the end of the cycle.
This app keeps records. It never holds or moves real money.

Read before working:
- `docs/RULES.md`: money rules and the test numbers. It wins over the design.
- `docs/BUILD-STEPS.md`: the build order. Do only the step I ask for.
- `design/*.html`: how each page must look. Its numbers are sample data, some are wrong.
- `docs/DESIGN.md`: what to change from the design for phones, contrast and states. It wins over `design/*.html`.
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
