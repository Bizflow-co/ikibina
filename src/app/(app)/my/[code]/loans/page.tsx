import type { Metadata } from "next";
import { Suspense } from "react";
import { BankIcon, BoltIcon, CheckIcon, TrendIcon } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { Panel } from "@/components/Panel";
import { StatCard, StatGrid } from "@/components/StatCard";
import ui from "@/components/ui.module.css";
import { formatRWF } from "@/lib/format";
import { en } from "@/messages/en";
import { canCancel } from "@/server/loan-policy";
import { getMyLoans } from "@/server/queries/loans";
import { CancelButton, RequestLoanButton } from "../../../org/[code]/loans/loan-forms";
import { HistoryTable, RequestList, type RequestRow } from "../../../org/[code]/loans/loan-parts";
import styles from "../../../org/[code]/loans/loans.module.css";

export const metadata: Metadata = { title: en.nav.myLoans };

const t = en.loans;

async function MyLoansBody({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // Only the logged-in member's own account and requests.
  const data = await getMyLoans(code);
  const { organisation, membership } = data.ctx;
  const actor = { role: membership.role, membershipId: membership.id };
  const actions = (r: RequestRow) =>
    canCancel(actor, { status: r.status, borrowerMembershipId: r.membershipId }) ? (
      <CancelButton code={organisation.code} id={r.id} />
    ) : null;

  return (
    <>
      <PageHeader
        title={en.nav.myLoans}
        sub={t.mySubtitle(organisation.name)}
        actions={data.cycle ? <RequestLoanButton code={organisation.code} /> : undefined}
      />

      {!data.cycle ? (
        <p className={ui.notice}>{t.noCycle}</p>
      ) : (
        <>
          <StatGrid columns={4}>
            <StatCard label={t.cards.principalOwed} amount={Math.max(0, data.totals.principalOwed)} sub={t.cards.principalOwedSub} accent="red" icon={<BankIcon />} index={0} />
            <StatCard label={t.cards.interestOwed} amount={data.totals.interestOwed} sub={t.cards.interestOwedSub} accent="amber" icon={<TrendIcon />} index={1} />
            <StatCard label={t.cards.interestPaid} amount={data.totals.interestPaid} sub={t.cards.interestPaidSub} accent="green" icon={<CheckIcon />} index={2} />
            <StatCard label={t.cards.amandeOwed} amount={data.totals.amandeOwed} sub={t.cards.amandeOwedSub} accent="gold" icon={<BoltIcon />} index={3} />
          </StatGrid>
          <div className={styles.notes}>
            {data.totals.loanAmandeOpen > 0 && (
              <p className={ui.notice}>{t.loanAmandeNote(formatRWF(data.totals.loanAmandeOpen))}</p>
            )}
            <p className={ui.hint}>{t.interestNote}</p>
          </div>
        </>
      )}

      <div className={styles.block}>
        <Panel title={t.requests.title} flush index={0}>
          <RequestList requests={data.requests} showName={false} actions={actions} />
        </Panel>
      </div>

      {data.cycle && (
        <div className={styles.block}>
          <Panel title={t.history.myTitle} sub={t.history.sub} flush index={1}>
            <HistoryTable months={data.months} />
          </Panel>
        </div>
      )}
    </>
  );
}

export default function MyLoansPage({ params }: PageProps<"/my/[code]/loans">) {
  return (
    <Suspense fallback={<div className={ui.skeleton} style={{ height: 480 }} aria-label={en.common.loading} />}>
      <MyLoansBody params={params} />
    </Suspense>
  );
}
