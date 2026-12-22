import { Suspense } from "react";
import { Chart } from "@/components/Chart";
import { BankIcon, ClockIcon, CoinsIcon, TrendIcon } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { Panel, PanelRow } from "@/components/Panel";
import { RecentList } from "@/components/RecentList";
import { StatCard, StatGrid } from "@/components/StatCard";
import ui from "@/components/ui.module.css";
import { formatRWF, periodShort } from "@/lib/format";
import { en } from "@/messages/en";
import { getMyDashboard } from "@/server/queries/dashboard";
import { RecordSavingButton } from "./record-saving";
import styles from "./my.module.css";

const t = en.dashboard.my;

async function MyOverview({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // Any active member of this group, and only their own records.
  const d = await getMyDashboard(code);
  const first = d.user.name.split(/\s+/)[0] ?? d.user.name;
  const group = d.organisation.name;
  const periods = d.cycle ? d.openPeriods.map(({ id, year, month }) => ({ id, year, month })) : [];

  return (
    <>
      <PageHeader
        title={t.title}
        sub={`${d.user.name} · ${group}`}
        badge={d.cycle && d.period ? en.dashboard.periodBadge(d.period.number, d.period.of) : undefined}
        actions={<RecordSavingButton code={d.organisation.code} periods={periods} />}
      />

      <section className={`${styles.banner} rise`}>
        <div>
          <h2 className={styles.greeting}>{t.greeting(first)}</h2>
          <p className={styles.intro}>{d.cycle ? t.intro(group, d.cycle.name) : t.introNoCycle(group)}</p>
        </div>
        <RecordSavingButton code={d.organisation.code} periods={periods} light />
      </section>

      {!d.cycle ? (
        <p className={`${ui.card} ${ui.empty}`}>{en.dashboard.noCycle}</p>
      ) : (
        <>
          <StatGrid>
            <StatCard
              label={t.shares}
              amount={d.shares}
              sub={t.sharesSub(formatRWF(d.openingShares))}
              chip={d.savedThisCycle > 0 ? t.sharesChip(formatRWF(d.savedThisCycle)) : undefined}
              accent="green"
              icon={<CoinsIcon />}
              index={0}
            />
            <StatCard
              label={t.pending}
              amount={d.pending.amount}
              sub={t.pendingSub(d.pending.count)}
              accent="amber"
              icon={<ClockIcon />}
              index={1}
            />
            <StatCard label={t.loans} amount={d.loansReceived} sub={t.loansSub} accent="primary" icon={<BankIcon />} index={2} />
            <StatCard label={t.profit} value="—" sub={t.profitSub} accent="gold" icon={<TrendIcon />} index={3} />
          </StatGrid>

          <PanelRow>
            <Panel
              title={t.chart.title}
              sub={d.period ? t.savedPeriods(d.savedPeriods, d.period.of) : t.chart.sub}
              index={2}
            >
              <Chart
                kind="bar"
                title={t.chart.title}
                labels={d.deposits.map(periodShort)}
                series={[{ label: t.chart.series, data: d.deposits.map((p) => p.amount), color: "success-fill" }]}
                height={300}
              />
            </Panel>
            <Panel title={t.activity} flush index={3}>
              <RecentList items={d.recent} showMember={false} />
            </Panel>
          </PanelRow>
        </>
      )}
    </>
  );
}

export default function MyPage({ params }: PageProps<"/my/[code]">) {
  return (
    <Suspense fallback={<div className={ui.skeleton} style={{ height: 420 }} aria-label={en.common.loading} />}>
      <MyOverview params={params} />
    </Suspense>
  );
}
