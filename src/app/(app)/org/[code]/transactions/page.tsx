import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ClosedPeriodBadge, StatusBadge } from "@/components/Badge";
import { BankIcon, BoltIcon, ClockIcon, CoinsIcon, FilterIcon, ReceiptIcon, TrendIcon } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { StatCard, StatGrid } from "@/components/StatCard";
import ui from "@/components/ui.module.css";
import { direction, displayState } from "@/lib/money";
import { formatDate, formatSignedRWF, periodLabel } from "@/lib/format";
import { en } from "@/messages/en";
import { requireOrgAdmin } from "@/server/access";
import {
  getCycleTotals,
  getFormOptions,
  getTransaction,
  listTransactions,
  PAGE_SIZE,
  parseFilters,
  type TransactionFilters,
} from "@/server/queries/transactions";
import { NewTransactionButton } from "./new-transaction";
import { TransactionDrawer } from "./transaction-detail";
import styles from "./transactions.module.css";

export const metadata: Metadata = { title: en.transactions.pageTitle };

const t = en.transactions;
type Search = Record<string, string | string[] | undefined>;

/** Builds this page's address from the filters, with some values changed. */
function hrefFor(base: string, f: TransactionFilters, change: Partial<TransactionFilters> & { tx?: string }) {
  const next = { ...f, ...change };
  const p = new URLSearchParams();
  if (next.q) p.set("q", next.q);
  if (next.period) p.set("period", next.period);
  if (next.member) p.set("member", next.member);
  if (next.type) p.set("type", next.type);
  if (next.status) p.set("status", next.status);
  if (next.sort !== "newest") p.set("sort", next.sort);
  if (next.page > 1) p.set("page", String(next.page));
  if (change.tx) p.set("tx", change.tx);
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}

async function Totals({ code }: { code: string }) {
  const data = await getCycleTotals(code);
  if (!data) return <p className={`${ui.notice} ${styles.block}`}>{t.totals.noCycle}</p>;
  const { totals, pending } = data;
  return (
    <section aria-label={t.totals.heading}>
      <h2 className="visually-hidden">{t.totals.heading}</h2>
      <StatGrid columns={3}>
        <StatCard label={t.totals.DEPOSIT} amount={totals.DEPOSIT} sub={data.cycleName} accent="primary" icon={<CoinsIcon />} index={0} />
        <StatCard label={t.totals.LOAN} amount={totals.LOAN} accent="red" icon={<BankIcon />} index={1} />
        <StatCard label={t.totals.REPAYMENT} amount={totals.REPAYMENT} accent="green" icon={<TrendIcon />} index={2} />
        <StatCard label={t.totals.AMANDE} amount={totals.AMANDE} accent="amber" icon={<BoltIcon />} index={3} />
        <StatCard label={t.totals.BANK_CHARGE} amount={totals.BANK_CHARGE} accent="gold" icon={<ReceiptIcon />} index={4} />
        <StatCard
          label={t.totals.pending}
          amount={pending.amount}
          sub={t.totals.pendingSub(pending.count)}
          accent="purple"
          icon={<ClockIcon />}
          index={5}
        />
      </StatGrid>
    </section>
  );
}

async function TransactionsBody({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Search> }) {
  const [{ code }, sp] = await Promise.all([params, searchParams]);
  const { organisation } = await requireOrgAdmin(code);
  const f = parseFilters(sp);
  const txId = typeof sp.tx === "string" ? sp.tx : "";
  const base = `/org/${organisation.code}/transactions`;

  const [options, list, detail] = await Promise.all([
    getFormOptions(code),
    listTransactions(code, f),
    txId ? getTransaction(code, txId) : Promise.resolve(null),
  ]);
  const pages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));
  const filtered = Boolean(f.q || f.period || f.member || f.type || f.status);
  const from = list.total === 0 ? 0 : (f.page - 1) * PAGE_SIZE + 1;
  const to = Math.min(f.page * PAGE_SIZE, list.total);

  return (
    <>
      <PageHeader
        title={t.pageTitle}
        sub={t.subtitle(organisation.name)}
        actions={<NewTransactionButton code={organisation.code} options={options} />}
      />

      <Suspense fallback={<div className={ui.skeleton} style={{ height: 110, marginBottom: 24 }} aria-hidden="true" />}>
        <Totals code={organisation.code} />
      </Suspense>

      {/* Filters: a plain GET form, so it works before JavaScript loads. On phones it folds away. */}
      <details className={styles.filters} open={filtered || undefined}>
        <summary className={styles.filtersSummary}>
          <FilterIcon /> {t.filters.open}
        </summary>
        <form action={base} className={styles.filterForm} role="search">
          <div className={`${ui.field} ${styles.searchField}`}>
            <label htmlFor="f-q" className={ui.label}>
              {t.filters.search}
            </label>
            <input id="f-q" name="q" type="search" defaultValue={f.q} placeholder={t.filters.searchPlaceholder} className={ui.input} />
          </div>
          <div className={ui.field}>
            <label htmlFor="f-period" className={ui.label}>
              {t.filters.period}
            </label>
            <select id="f-period" name="period" defaultValue={f.period} className={ui.input}>
              <option value="">{t.filters.allPeriods}</option>
              {options.periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {periodLabel(p)}
                  {p.status === "CLOSED" ? ` (${en.states.CLOSED_PERIOD.toLowerCase()})` : ""}
                </option>
              ))}
            </select>
          </div>
          <div className={ui.field}>
            <label htmlFor="f-member" className={ui.label}>
              {t.filters.member}
            </label>
            <select id="f-member" name="member" defaultValue={f.member} className={ui.input}>
              <option value="">{t.filters.allMembers}</option>
              {options.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
          <div className={ui.field}>
            <label htmlFor="f-type" className={ui.label}>
              {t.filters.type}
            </label>
            <select id="f-type" name="type" defaultValue={f.type} className={ui.input}>
              <option value="">{t.filters.allTypes}</option>
              {(["DEPOSIT", "LOAN", "REPAYMENT", "AMANDE", "BANK_CHARGE", "PAYOUT"] as const).map((ty) => (
                <option key={ty} value={ty}>
                  {en.types[ty]}
                </option>
              ))}
            </select>
          </div>
          <div className={ui.field}>
            <label htmlFor="f-status" className={ui.label}>
              {t.filters.status}
            </label>
            <select id="f-status" name="status" defaultValue={f.status} className={ui.input}>
              <option value="">{t.filters.allStatuses}</option>
              {(["PENDING", "CONFIRMED", "REJECTED", "REVERSED", "REVERSAL"] as const).map((s) => (
                <option key={s} value={s}>
                  {en.states[s]}
                </option>
              ))}
            </select>
          </div>
          <div className={ui.field}>
            <label htmlFor="f-sort" className={ui.label}>
              {t.filters.sort}
            </label>
            <select id="f-sort" name="sort" defaultValue={f.sort} className={ui.input}>
              <option value="newest">{t.filters.sortNewest}</option>
              <option value="oldest">{t.filters.sortOldest}</option>
              <option value="largest">{t.filters.sortLargest}</option>
              <option value="smallest">{t.filters.sortSmallest}</option>
            </select>
          </div>
          <div className={styles.filterButtons}>
            <button type="submit" className={`${ui.button} ${ui.primary}`}>
              {t.filters.apply}
            </button>
            <Link href={base} className={`${ui.button} ${ui.secondary}`}>
              {t.filters.clear}
            </Link>
          </div>
        </form>
      </details>

      <section className={styles.tableCard} aria-labelledby="tx-heading">
        <div className={styles.tableHead}>
          <h2 id="tx-heading" className={styles.tableTitle}>
            {t.table.caption}
          </h2>
          <span className={styles.count}>{t.table.count(list.total)}</span>
        </div>

        {list.total === 0 ? (
          <p className={ui.empty}>{filtered ? t.noMatch : t.empty}</p>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t.table.date}</th>
                <th scope="col">{t.table.type}</th>
                <th scope="col">{t.table.member}</th>
                <th scope="col">{t.table.period}</th>
                <th scope="col" className={styles.num}>
                  {t.table.amount}
                </th>
                <th scope="col">{t.table.status}</th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((r) => {
                const dir = direction(r.type);
                return (
                  <tr key={r.id}>
                    <td data-label={t.table.date}>{formatDate(r.occurredOn)}</td>
                    <td data-label={t.table.type}>
                      <Link href={hrefFor(base, f, { tx: r.id })} className={styles.rowLink}>
                        {en.types[r.type]}
                        <span className="visually-hidden">, {t.table.open}</span>
                      </Link>
                    </td>
                    <td data-label={t.table.member} className={styles.member}>
                      {r.memberName ?? <span className={styles.muted}>{t.table.group}</span>}
                    </td>
                    <td data-label={t.table.period}>
                      {periodLabel(r.period)} {r.period.status === "CLOSED" && <ClosedPeriodBadge />}
                    </td>
                    <td data-label={t.table.amount} className={`${styles.num} ${ui.money} ${dir === "in" ? ui.moneyIn : ui.moneyOut}`}>
                      {formatSignedRWF(r.amount, dir)}
                    </td>
                    <td data-label={t.table.status}>
                      <StatusBadge state={displayState(r)} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {pages > 1 && (
          <nav className={styles.pagination} aria-label={t.pages.label}>
            <span className={styles.count}>{t.pages.info(from, to, list.total)}</span>
            <span className={ui.actions}>
              {f.page > 1 ? (
                <Link className={`${ui.button} ${ui.secondary}`} href={hrefFor(base, f, { page: f.page - 1 })}>
                  {t.pages.previous}
                </Link>
              ) : null}
              {f.page < pages ? (
                <Link className={`${ui.button} ${ui.secondary}`} href={hrefFor(base, f, { page: f.page + 1 })}>
                  {t.pages.next}
                </Link>
              ) : null}
            </span>
          </nav>
        )}
      </section>

      {txId && (
        <TransactionDrawer
          code={organisation.code}
          detail={detail}
          role={options.role}
          closeHref={hrefFor(base, f, {})}
        />
      )}
    </>
  );
}

export default function TransactionsPage({ params, searchParams }: PageProps<"/org/[code]/transactions">) {
  return (
    <Suspense fallback={<div className={ui.skeleton} style={{ height: 480 }} aria-label={en.common.loading} />}>
      <TransactionsBody params={params} searchParams={searchParams} />
    </Suspense>
  );
}
