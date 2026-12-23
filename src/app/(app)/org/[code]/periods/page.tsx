import type { Metadata } from "next";
import { Suspense } from "react";
import { Badge } from "@/components/Badge";
import { PageHeader } from "@/components/PageHeader";
import { Panel } from "@/components/Panel";
import ui from "@/components/ui.module.css";
import { closeTotals } from "@/lib/money";
import { formatDate, formatRWF, periodLabel } from "@/lib/format";
import { en } from "@/messages/en";
import { getPeriodsPage } from "@/server/queries/periods";
import { ClosePeriodButton, CloseCycleForm, PayoutButton, ReopenButton } from "./period-forms";
import styles from "./periods.module.css";

export const metadata: Metadata = { title: en.periods.pageTitle };

const t = en.periods;

type PageData = Awaited<ReturnType<typeof getPeriodsPage>>;
type Preview = NonNullable<NonNullable<PageData["cycle"]>["preview"]>;
type Facts = NonNullable<PageData["cycle"]>["facts"];

/** What the admin checks before closing a month. Rendered here, shown in the modal. */
function ClosePreview({ p }: { p: Preview }) {
  const c = t.close;
  return (
    <div className={styles.preview}>
      <p>{c.intro}</p>
      {p.notOver && <p className={ui.notice}>{c.notOver}</p>}
      {p.pending > 0 ? (
        <p className={ui.alert} role="alert">
          {c.pending(p.pending)}
        </p>
      ) : (
        <p className={ui.hint}>{c.noPending}</p>
      )}

      <section>
        <h3 className={styles.subhead}>{c.missingTitle}</h3>
        {p.missing.length === 0 ? (
          <p className={ui.hint}>{c.missingNone}</p>
        ) : (
          <>
            <dl className={styles.facts}>
              {p.missing.map((m) => (
                <div key={m.membershipId} className={styles.pair}>
                  <dt>
                    {m.name} · {c.saved} {formatRWF(m.saved)}
                  </dt>
                  <dd className="tabular">
                    {c.short} {formatRWF(m.short)}
                  </dd>
                </div>
              ))}
            </dl>
            {p.lateSavingAmande > 0 && <p className={ui.hint}>{c.missingHint(formatRWF(p.lateSavingAmande))}</p>}
          </>
        )}
      </section>

      <section>
        <h3 className={styles.subhead}>{c.loansTitle}</h3>
        {p.loans.length === 0 ? (
          <p className={ui.hint}>{c.loansNone}</p>
        ) : (
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">{c.member}</th>
                  <th scope="col" className={styles.num}>{c.base}</th>
                  <th scope="col" className={styles.num}>{c.interest}</th>
                  <th scope="col" className={styles.num}>{c.repaid}</th>
                  <th scope="col" className={styles.num}>{c.balance}</th>
                  <th scope="col" className={styles.num}>{c.amande}</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {p.loans.map((l) => (
                  <tr key={l.membershipId}>
                    <th scope="row">{l.name}</th>
                    <td className={styles.num}>{formatRWF(l.base)}</td>
                    <td className={styles.num}>{formatRWF(l.interest)}</td>
                    <td className={styles.num}>{formatRWF(l.repayments)}</td>
                    <td className={styles.num}>{formatRWF(l.closingBalance)}</td>
                    <td className={styles.num}>{formatRWF(l.amande)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="tabular">
                <tr>
                  <td>{c.total}</td>
                  <td />
                  <td className={styles.num}>{formatRWF(p.interestTotal)}</td>
                  <td />
                  <td />
                  <td className={styles.num}>{formatRWF(p.amandeTotal)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      <dl className={styles.facts}>
        <dt>{c.cash}</dt>
        <dd className="tabular">{formatRWF(p.cash)}</dd>
      </dl>
    </div>
  );
}

/** Each member's profit, debt taken off, payout and what carries over. */
function CyclePreview({ facts }: { facts: Facts }) {
  const c = t.cycle;
  const totals = closeTotals(facts.rows);
  return (
    <>
      <dl className={styles.facts}>
        <dt>{c.interestReceived}</dt>
        <dd className="tabular">{formatRWF(facts.profit.interestReceived)}</dd>
        <dt>{c.amandeReceived}</dt>
        <dd className="tabular">{formatRWF(facts.profit.amandeReceived)}</dd>
        <dt>{c.bankCharges}</dt>
        <dd className="tabular">− {formatRWF(facts.profit.bankCharges)}</dd>
        <dt>
          <strong>{c.netProfit}</strong>
        </dt>
        <dd className="tabular">{formatRWF(facts.net)}</dd>
      </dl>

      {facts.net < 0 ? (
        <p className={ui.alert} role="alert">
          {c.negative}
        </p>
      ) : (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{c.member}</th>
                <th scope="col" className={styles.num}>{c.shares}</th>
                <th scope="col" className={styles.num}>{c.profit}</th>
                <th scope="col" className={styles.num}>{c.debt}</th>
                <th scope="col" className={styles.num}>{c.fromProfit}</th>
                <th scope="col" className={styles.num}>{c.fromSavings}</th>
                <th scope="col" className={styles.num}>{c.payout}</th>
                <th scope="col" className={styles.num}>{c.carried}</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {facts.rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row">
                    {r.name}
                    {r.credit > 0 && <div className={styles.meta}>{c.credit(formatRWF(r.credit))}</div>}
                  </th>
                  <td className={styles.num}>{formatRWF(r.shares)}</td>
                  <td className={styles.num}>{formatRWF(r.profit)}</td>
                  <td className={styles.num}>{formatRWF(r.amandeDebt + r.interestDebt + r.principalDebt)}</td>
                  <td className={styles.num}>{formatRWF(r.fromProfit)}</td>
                  <td className={styles.num}>{formatRWF(r.fromSavings)}</td>
                  <td className={styles.num}>
                    <strong>{formatRWF(r.payout)}</strong>
                  </td>
                  <td className={styles.num}>{formatRWF(r.carriedLoan + r.carriedAmande)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="tabular">
              <tr>
                <td>{c.total}</td>
                <td className={styles.num}>{formatRWF(totals.shares)}</td>
                <td className={styles.num}>{formatRWF(totals.profit)}</td>
                <td />
                <td className={styles.num}>{formatRWF(totals.fromProfit)}</td>
                <td className={styles.num}>{formatRWF(totals.fromSavings)}</td>
                <td className={styles.num}>{formatRWF(totals.payout)}</td>
                <td className={styles.num}>{formatRWF(totals.carriedLoan + totals.carriedAmande)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <dl className={styles.facts}>
        <dt>{c.cash}</dt>
        <dd className="tabular">{formatRWF(facts.cash)}</dd>
      </dl>
      {facts.net >= 0 && totals.payout > facts.cash && (
        <p className={ui.notice}>{c.cashShort(formatRWF(facts.cash), formatRWF(totals.payout))}</p>
      )}
      <p className={ui.hint}>{c.nextCycle}</p>
    </>
  );
}

function Payouts({ code, data, isTreasurer }: { code: string; data: PageData; isTreasurer: boolean }) {
  const p = data.payouts;
  if (!p) return null;
  const periods = data.cycle?.openPeriods ?? [];
  return (
    <div className={styles.block}>
      <Panel title={t.payouts.title(p.name)} flush index={2}>
        {p.rows.length === 0 ? (
          <p className={ui.empty}>{t.payouts.empty}</p>
        ) : (
          <ul className={styles.list}>
            {p.rows.map((r) => (
              <li key={r.id} className={styles.item}>
                <div className={styles.itemTop}>
                  <span>
                    <span className={styles.itemName}>{r.name} · </span>
                    <span className={`${styles.itemAmount} tabular`}>{formatRWF(r.amount)}</span>
                  </span>
                  {r.amount <= 0 ? (
                    <Badge tone="neutral">{t.payouts.nothing}</Badge>
                  ) : r.paid ? (
                    <Badge tone="confirmed">{t.payouts.paid}</Badge>
                  ) : (
                    <Badge tone="pending">{t.payouts.toPay}</Badge>
                  )}
                </div>
                {isTreasurer && r.amount > 0 && !r.paid && (
                  <div className={styles.itemActions}>
                    <PayoutButton code={code} share={{ id: r.id, name: r.name, amount: r.amount }} periods={periods} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {!isTreasurer && <p className={`${ui.hint} ${styles.cycleBody}`}>{t.payouts.onlyTreasurer}</p>}
      </Panel>
    </div>
  );
}

async function PeriodsBody({ params }: PageProps<"/org/[code]/periods">) {
  const { code } = await params;
  const data = await getPeriodsPage(code);
  const { organisation, membership } = data.ctx;
  const isTreasurer = membership.role === "TREASURER";
  const cycle = data.cycle;

  if (!cycle) {
    return (
      <>
        <PageHeader title={t.pageTitle} sub={organisation.name} />
        <p className={ui.notice}>{t.noCycle}</p>
        <Payouts code={organisation.code} data={data} isTreasurer={isTreasurer} />
      </>
    );
  }

  return (
    <>
      <PageHeader title={t.pageTitle} sub={t.subtitle(organisation.name, cycle.name)} />

      <Payouts code={organisation.code} data={data} isTreasurer={isTreasurer} />

      <div className={styles.block}>
        <Panel title={t.list} flush index={0}>
          <ul className={styles.list}>
            {cycle.months.map((m) => {
              const label = periodLabel(m);
              return (
                <li key={m.id} className={styles.item}>
                  <div className={styles.itemTop}>
                    <span className={styles.itemName}>{label}</span>
                    {m.status === "CLOSED" ? (
                      <Badge tone="neutral">{t.closed}</Badge>
                    ) : m.started ? (
                      <Badge tone="info">{t.open}</Badge>
                    ) : (
                      <Badge tone="neutral">{t.notStarted}</Badge>
                    )}
                  </div>
                  {m.closedAt && <p className={styles.meta}>{t.closedOn(formatDate(m.closedAt))}</p>}
                  {(m.closable || m.reopenable) && (
                    <div className={styles.itemActions}>
                      {m.closable && cycle.preview && (
                        <ClosePeriodButton code={organisation.code} periodId={m.id} month={label} blocked={cycle.preview.pending > 0}>
                          <ClosePreview p={cycle.preview} />
                        </ClosePeriodButton>
                      )}
                      {m.reopenable && <ReopenButton code={organisation.code} periodId={m.id} month={label} />}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>

      <div className={styles.block}>
        <Panel title={t.cycle.title} sub={t.cycle.intro} flush index={1}>
          <div className={styles.cycleBody}>
            {!cycle.ready && <p className={ui.notice}>{t.cycle.notReady}</p>}
            <CyclePreview facts={cycle.facts} />
            <CloseCycleForm code={organisation.code} cycleId={cycle.id} ready={cycle.ready && cycle.facts.net >= 0} />
          </div>
        </Panel>
      </div>
    </>
  );
}

export default function PeriodsPage(props: PageProps<"/org/[code]/periods">) {
  return (
    <Suspense fallback={<div className={ui.skeleton} style={{ height: 480 }} aria-label={en.common.loading} />}>
      <PeriodsBody {...props} />
    </Suspense>
  );
}
