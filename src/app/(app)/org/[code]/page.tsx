import Link from "next/link";
import type { CSSProperties } from "react";
import { Suspense } from "react";
import { Badge } from "@/components/Badge";
import { Chart, type ChartColor } from "@/components/Chart";
import { BankIcon, BoltIcon, CoinsIcon, UsersIcon } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { Panel, PanelRow } from "@/components/Panel";
import { RecentList } from "@/components/RecentList";
import { StatCard, StatGrid } from "@/components/StatCard";
import ui from "@/components/ui.module.css";
import { formatRWF, initials, periodShort } from "@/lib/format";
import { en } from "@/messages/en";
import { getGroupDashboard } from "@/server/queries/dashboard";
import styles from "./overview.module.css";

const t = en.dashboard;

const TYPE_ORDER = ["DEPOSIT", "LOAN", "REPAYMENT", "AMANDE", "BANK_CHARGE"] as const;
const TYPE_COLORS: ChartColor[] = ["primary", "danger", "success-fill", "pending-fill", "accent"];

async function Overview({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // Chairman or Treasurer of this group only; anyone else gets "not found".
  const d = await getGroupDashboard(code);
  const base = `/org/${d.organisation.code}`;

  if (!d.cycle) {
    return (
      <>
        <PageHeader title={en.nav.overview} sub={d.organisation.name} />
        <p className={`${ui.card} ${ui.empty}`}>{t.noCycle}</p>
      </>
    );
  }

  const typeTotals = TYPE_ORDER.map((ty) => d.totals[ty]);
  const anyTotals = typeTotals.some((v) => v > 0);

  return (
    <>
      <PageHeader
        title={en.nav.overview}
        sub={`${d.organisation.name} · ${d.cycle.name}`}
        badge={d.period ? t.periodBadge(d.period.number, d.period.of) : undefined}
        actions={
          <>
            <Link href={`${base}/transactions`} className={`${ui.button} ${ui.secondary}`}>
              {en.nav.transactions}
            </Link>
            <Link href={`${base}/members`} className={`${ui.button} ${ui.primary}`}>
              <UsersIcon />
              {en.nav.members}
            </Link>
          </>
        }
      />

      <StatGrid>
        <StatCard label={t.cards.members} amount={d.members} format="number" sub={d.organisation.name} icon={<UsersIcon />} index={0} />
        <StatCard
          label={t.cards.savings}
          amount={d.savingsHeld}
          sub={t.cards.savingsSub}
          chip={d.totals.DEPOSIT > 0 ? t.cards.savingsChip(formatRWF(d.totals.DEPOSIT)) : undefined}
          accent="green"
          icon={<CoinsIcon />}
          index={1}
        />
        <StatCard label={t.cards.loans} amount={d.totals.LOAN} sub={t.cards.loansSub} accent="amber" icon={<BankIcon />} index={2} />
        <StatCard label={t.cards.amande} amount={d.totals.AMANDE} sub={t.cards.amandeSub} accent="gold" icon={<BoltIcon />} index={3} />
      </StatGrid>

      {d.pending.count > 0 && (
        <p className={`${styles.notice} rise`} role="status">
          <span>{t.pendingNotice(d.pending.count)}</span>
          <Link href={`${base}/transactions?status=PENDING`}>{t.pendingLink}</Link>
        </p>
      )}

      <PanelRow>
        <Panel title={t.depositsChart.title} sub={t.depositsChart.sub} index={2}>
          <Chart
            kind="bar"
            title={t.depositsChart.title}
            labels={d.deposits.map(periodShort)}
            series={[{ label: t.depositsChart.series, data: d.deposits.map((p) => p.amount), color: "primary" }]}
            height={300}
          />
        </Panel>
        <Panel title={t.typesChart.title} sub={t.typesChart.sub} index={3}>
          {anyTotals ? (
            <Chart
              kind="doughnut"
              title={t.typesChart.title}
              labels={TYPE_ORDER.map((ty) => en.types[ty])}
              series={[{ label: t.typesChart.series, data: typeTotals, color: "primary" }]}
              sliceColors={TYPE_COLORS}
              height={300}
            />
          ) : (
            <p className={ui.empty}>{t.typesChart.empty}</p>
          )}
        </Panel>
      </PanelRow>

      <PanelRow>
        <Panel
          title={t.summary.title}
          flush
          index={4}
          action={
            <Link href={`${base}/members`} className={`${ui.button} ${ui.secondary}`}>
              {t.summary.viewAll}
            </Link>
          }
        >
          {d.memberSummary.length === 0 ? (
            <p className={ui.empty}>{t.summary.empty}</p>
          ) : (
            <ul className={styles.members}>
              {d.memberSummary.map((m, i) => (
                <li key={m.id} className={`${styles.member} rise`} style={{ "--i": i + 4 } as CSSProperties}>
                  <span className={`${styles.avatar} ${styles[`a${i % 5}`]}`} aria-hidden="true">
                    {initials(m.name)}
                  </span>
                  <span className={styles.who}>
                    <Link href={`${base}/members?m=${m.id}`} className={styles.name}>
                      {m.name}
                    </Link>
                    <span className={styles.meta}>{t.summary.roleNumber(en.orgs.roles[m.role], m.memberNumber)}</span>
                  </span>
                  <span className={styles.bar}>
                    <span className={styles.percent}>{m.percent}%</span>
                    <span
                      className={styles.track}
                      role="img"
                      aria-label={t.summary.shareOfGroup(m.percent)}
                    >
                      <span className={styles.fill} style={{ "--w": `${m.percent}%` } as CSSProperties} />
                    </span>
                  </span>
                  <span className={`${styles.amount} tabular`}>{formatRWF(m.shares)}</span>
                  <span className={styles.badge}>
                    {m.pending > 0 && <Badge tone="pending">{t.summary.pending(m.pending)}</Badge>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel
          title={t.activity.title}
          flush
          index={5}
          action={
            <Link href={`${base}/transactions`} className={`${ui.button} ${ui.secondary}`}>
              {t.activity.viewAll}
            </Link>
          }
        >
          <RecentList items={d.recent} />
        </Panel>
      </PanelRow>
    </>
  );
}

export default function OrgPage({ params }: PageProps<"/org/[code]">) {
  return (
    <Suspense fallback={<div className={ui.skeleton} style={{ height: 420 }} aria-label={en.common.loading} />}>
      <Overview params={params} />
    </Suspense>
  );
}
