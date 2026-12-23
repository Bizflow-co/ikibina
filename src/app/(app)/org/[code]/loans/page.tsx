import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BankIcon, BoltIcon, CoinsIcon, TrendIcon, ReceiptIcon, CheckIcon } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { Panel } from "@/components/Panel";
import { StatCard, StatGrid } from "@/components/StatCard";
import { Badge } from "@/components/Badge";
import ui from "@/components/ui.module.css";
import { formatRWF, periodLabel } from "@/lib/format";
import { en } from "@/messages/en";
import { approval, canCancel, canPayOut, canReject } from "@/server/loan-policy";
import { getGroupLoans, getMemberLoanHistory } from "@/server/queries/loans";
import {
  ApproveButton,
  CancelButton,
  ChargeAmandeButton,
  PayAmandeButton,
  PayOutButton,
  RejectButton,
  RepaymentButton,
  RequestLoanButton,
  WaiveButton,
} from "./loan-forms";
import { HistoryTable, RequestList, type RequestRow } from "./loan-parts";
import styles from "./loans.module.css";

export const metadata: Metadata = { title: en.loans.pageTitle };

const t = en.loans;

async function LoansBody({ params, searchParams }: PageProps<"/org/[code]/loans">) {
  const [{ code }, sp] = await Promise.all([params, searchParams]);
  const data = await getGroupLoans(code);
  const { organisation, membership } = data.ctx;
  const base = `/org/${organisation.code}/loans`;
  const active = data.members.filter((m) => m.status === "ACTIVE").map((m) => ({ id: m.id, name: m.user.name }));
  const header = (actions?: React.ReactNode) => (
    <PageHeader title={t.pageTitle} sub={t.subtitle(organisation.name)} actions={actions} />
  );

  if (!data.cycle) {
    return (
      <>
        {header()}
        <p className={ui.notice}>{t.noCycle}</p>
      </>
    );
  }

  const actor = { role: membership.role, membershipId: membership.id };
  const accounts = new Map(data.accounts.map((a) => [a.id, a]));
  const historyId = typeof sp.m === "string" ? sp.m : "";
  const history = historyId ? await getMemberLoanHistory(code, historyId) : null;

  const requestActions = (r: RequestRow) => {
    const state = {
      status: r.status,
      borrowerRole: r.membership.role,
      borrowerMembershipId: r.membershipId,
      chairmanApproved: r.chairmanApprovedAt !== null,
      treasurerApproved: r.treasurerApprovedAt !== null,
    };
    // A placeholder note only asks "could this person approve?"; the real note is typed in the form.
    const mayApprove = approval(actor, state, "board").ok;
    const view = { id: r.id, amount: r.amount, memberName: r.membership.user.name, borrowerRole: r.membership.role };
    const a = accounts.get(r.membershipId);
    const buttons = [
      mayApprove && (
        <ApproveButton
          key="approve"
          code={organisation.code}
          request={view}
          facts={{ shares: a?.shares ?? 0, balance: a?.balance ?? 0, cash: data.cash }}
        />
      ),
      canPayOut(actor, state) && <PayOutButton key="pay" code={organisation.code} request={view} periods={data.openPeriods} />,
      canReject(actor, state) && <RejectButton key="reject" code={organisation.code} id={r.id} />,
      canCancel(actor, state) && <CancelButton key="cancel" code={organisation.code} id={r.id} />,
    ].filter(Boolean);
    return buttons.length ? buttons : null;
  };

  const withLoan = data.accounts.filter((a) => a.balance !== 0 || a.interestPaid > 0 || a.amandeOwed > 0);
  const penalties = data.penalties;
  const tot = data.totals;

  return (
    <>
      {header(
        <>
          <RequestLoanButton code={organisation.code} members={active} />
          <RepaymentButton code={organisation.code} members={active} periods={data.openPeriods} />
          <ChargeAmandeButton
            code={organisation.code}
            members={active}
            periods={data.openPeriods}
            lateAmount={data.lateSavingAmande}
          />
        </>,
      )}

      <section aria-label={t.cards.principalOwed}>
        <StatGrid columns={3}>
          <StatCard label={t.cards.principalOwed} amount={tot.principalOwed} sub={t.cards.principalOwedSub} accent="red" icon={<BankIcon />} index={0} />
          <StatCard label={t.cards.interestOwed} amount={tot.interestOwed} sub={t.cards.interestOwedSub} accent="amber" icon={<TrendIcon />} index={1} />
          <StatCard label={t.cards.interestPaid} amount={tot.interestPaid} sub={t.cards.interestPaidSub} accent="green" icon={<CheckIcon />} index={2} />
          <StatCard label={t.cards.amandeOwed} amount={tot.amandeOwed} sub={t.cards.amandeOwedSub} accent="gold" icon={<BoltIcon />} index={3} />
          <StatCard label={t.cards.amandePaid} amount={tot.amandePaid} sub={t.cards.amandePaidSub} accent="purple" icon={<ReceiptIcon />} index={4} />
          <StatCard label={t.cards.cash} amount={data.cash} sub={t.cards.cashSub} accent="primary" icon={<CoinsIcon />} index={5} />
        </StatGrid>
      </section>

      <div className={styles.notes}>
        {tot.loanAmandeOpen > 0 && <p className={ui.notice}>{t.loanAmandeNote(formatRWF(tot.loanAmandeOpen))}</p>}
        <p className={ui.hint}>{t.interestNote}</p>
      </div>

      <div className={styles.block}>
        <Panel title={t.requests.title} flush index={0}>
          <RequestList requests={data.requests} showName actions={requestActions} />
        </Panel>
      </div>

      {history && (
        <div className={styles.block} id="history">
          <Panel
            title={t.history.title(history.name)}
            sub={t.history.sub}
            flush
            action={
              <Link href={base} className={`${ui.button} ${ui.secondary}`}>
                {t.history.close}
              </Link>
            }
          >
            <HistoryTable months={history.months} />
          </Panel>
        </div>
      )}

      <div className={styles.block}>
        <Panel title={t.balances.title} flush index={1}>
          {withLoan.length === 0 ? (
            <p className={ui.empty}>{t.balances.none}</p>
          ) : (
            <div className={styles.scroll}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th scope="col">{t.balances.member}</th>
                    <th scope="col" className={styles.num}>{t.balances.principal}</th>
                    <th scope="col" className={styles.num}>{t.balances.interest}</th>
                    <th scope="col" className={styles.num}>{t.balances.total}</th>
                    <th scope="col" className={styles.num}>{t.balances.interestPaid}</th>
                    <th scope="col" className={styles.num}>{t.balances.amande}</th>
                    <th scope="col">
                      <span className="visually-hidden">{t.balances.history}</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {withLoan.map((a) => (
                    <tr key={a.id}>
                      <th scope="row">{a.name}</th>
                      <td className={styles.num}>{formatRWF(Math.max(0, a.principalOwed))}</td>
                      <td className={styles.num}>{formatRWF(a.interestOwed)}</td>
                      <td className={styles.num}>
                        {a.balance < 0 ? (
                          <Badge tone="info">
                            {t.balances.credit} {formatRWF(-a.balance)}
                          </Badge>
                        ) : (
                          formatRWF(a.balance)
                        )}
                      </td>
                      <td className={styles.num}>{formatRWF(a.interestPaid)}</td>
                      <td className={styles.num}>{formatRWF(a.amandeOwed)}</td>
                      <td>
                        <Link href={`${base}?m=${a.id}#history`} className={styles.link}>
                          {t.balances.history}
                          <span className="visually-hidden">: {a.name}</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      <div className={styles.block}>
        <Panel title={t.amande.title} flush index={2}>
          {penalties.length === 0 ? (
            <p className={ui.empty}>{t.amande.empty}</p>
          ) : (
            <ul className={styles.list}>
              {penalties.map((p) => (
                <li key={p.id} className={styles.item}>
                  <div className={styles.itemTop}>
                    <span>
                      <span className={styles.itemName}>{p.memberName} · </span>
                      <span className={`${styles.itemAmount} tabular`}>{formatRWF(p.amount)}</span>
                    </span>
                    {p.waivedAt ? (
                      <Badge tone="neutral">{t.amande.waived}</Badge>
                    ) : p.owed === 0 ? (
                      <Badge tone="confirmed">{t.amande.paid}</Badge>
                    ) : (
                      <Badge tone="pending">
                        {t.amande.owed} {formatRWF(p.owed)}
                      </Badge>
                    )}
                  </div>
                  <p className={styles.meta}>
                    {t.amande.kinds[p.kind]} · {periodLabel(p.period)}
                    {p.reason ? ` · ${p.reason}` : ""}
                    {p.waiveReason ? ` · ${t.amande.waived}: ${p.waiveReason}` : ""}
                  </p>
                  {!p.waivedAt && (p.payable > 0 || (p.paid === 0 && p.pending === 0)) && (
                    <div className={styles.itemActions}>
                      {p.payable > 0 && (
                        <PayAmandeButton
                          code={organisation.code}
                          penalty={{ id: p.id, memberName: p.memberName, payable: p.payable }}
                          periods={data.openPeriods}
                        />
                      )}
                      {p.paid === 0 && p.pending === 0 && <WaiveButton code={organisation.code} id={p.id} />}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

export default function LoansPage(props: PageProps<"/org/[code]/loans">) {
  return (
    <Suspense fallback={<div className={ui.skeleton} style={{ height: 480 }} aria-label={en.common.loading} />}>
      <LoansBody {...props} />
    </Suspense>
  );
}
