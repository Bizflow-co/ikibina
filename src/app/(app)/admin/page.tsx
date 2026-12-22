import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { Badge } from "@/components/Badge";
import { Chart } from "@/components/Chart";
import { BuildingIcon, ClockIcon, CoinsIcon, LockIcon, UsersIcon } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { Panel, PanelRow } from "@/components/Panel";
import { StatCard, StatGrid } from "@/components/StatCard";
import ui from "@/components/ui.module.css";
import { formatDate, formatRWF } from "@/lib/format";
import { sumRwf } from "@/lib/money";
import { en } from "@/messages/en";
import { listActivity, listGroups, listPlans } from "@/server/queries/admin";
import { GroupPlanSelect, RegisterGroupButton } from "./admin-forms";
import styles from "./admin.module.css";

export const metadata: Metadata = { title: en.superAdmin.overviewTitle };

const t = en.superAdmin;
const d = en.dashboard.admin;

async function Overview() {
  // listGroups and listPlans both check requireSuperAdmin.
  const [groups, plans, activity] = await Promise.all([listGroups(), listPlans(), listActivity(6)]);
  const activeGroups = groups.filter((g) => g.status === "ACTIVE").length;
  const offered = plans.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name, maxMembers: p.maxMembers }));

  return (
    <>
      <PageHeader title={t.overviewTitle} actions={<RegisterGroupButton plans={offered} />} />
      <p className={`${styles.scope} rise`}>
        <LockIcon />
        <span>{t.scope}</span>
      </p>

      <StatGrid columns={3}>
        <StatCard
          label={t.cards.groups}
          amount={groups.length}
          format="number"
          sub={t.cards.groupsSub(activeGroups, groups.length - activeGroups)}
          accent="purple"
          icon={<BuildingIcon />}
          index={0}
        />
        <StatCard
          label={t.cards.members}
          amount={groups.reduce((n, g) => n + g.activeMembers, 0)}
          format="number"
          sub={t.cards.membersSub}
          accent="primary"
          icon={<UsersIcon />}
          index={1}
        />
        <StatCard
          label={t.cards.savings}
          amount={sumRwf(groups.map((g) => g.savingsHeld), "savings held")}
          sub={t.cards.savingsSub}
          accent="green"
          icon={<CoinsIcon />}
          index={2}
        />
      </StatGrid>

      <PanelRow>
        <Panel title={d.chart.title} sub={d.chart.sub} index={2}>
          {groups.length === 0 ? (
            <p className={ui.empty}>{t.empty}</p>
          ) : (
            <Chart
              kind="bar"
              title={d.chart.title}
              labels={groups.map((g) => g.name)}
              series={[{ label: d.chart.series, data: groups.map((g) => g.savingsHeld), color: "primary" }]}
              height={300}
            />
          )}
        </Panel>
        <Panel
          title={d.activity}
          flush
          index={3}
          action={
            <Link href="/admin/activity" className={`${ui.button} ${ui.secondary}`}>
              {d.viewAll}
            </Link>
          }
        >
          {activity.length === 0 ? (
            <p className={ui.empty}>{t.activity.empty}</p>
          ) : (
            <ul className={styles.feed}>
              {activity.map((a, i) => (
                <li key={a.id} className={`${styles.feedItem} rise`} style={{ "--i": i + 3 } as CSSProperties}>
                  <span className={styles.feedIcon}>
                    <ClockIcon />
                  </span>
                  <span className={styles.feedText}>
                    <span className={styles.name}>{t.activity.actions[a.action]}</span>
                    <span className={styles.sub}>{a.groupName ?? t.activity.platform}</span>
                  </span>
                  <span className={styles.feedDate}>{formatDate(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </PanelRow>

      <section className={`${styles.tableCard} rise`} style={{ "--i": 4 } as CSSProperties} aria-labelledby="groups-heading">
        <h2 id="groups-heading" className={styles.tableHead}>
          {t.table.caption}
        </h2>
        {groups.length === 0 ? (
          <p className={ui.empty}>{t.empty}</p>
        ) : (
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{t.table.name}</th>
                <th scope="col" className={styles.num}>
                  {t.table.members}
                </th>
                <th scope="col" className={styles.num}>
                  {t.table.savings}
                </th>
                <th scope="col">{t.table.plan}</th>
                <th scope="col">{t.table.status}</th>
                <th scope="col">{t.table.created}</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.id}>
                  <td>
                    <span className={styles.name}>{g.name}</span>
                    <span className={styles.sub}>{g.code}</span>
                  </td>
                  <td data-label={t.table.members} className={`${styles.num} tabular`}>
                    {g.activeMembers}
                    {g.plan?.maxMembers ? ` / ${g.plan.maxMembers}` : ""}
                  </td>
                  <td data-label={t.table.savings} className={`${styles.num} ${ui.money}`}>
                    {formatRWF(g.savingsHeld)}
                  </td>
                  <td data-label={t.table.plan}>
                    <GroupPlanSelect organisationId={g.id} groupName={g.name} currentPlanId={g.plan?.id ?? ""} plans={offered} />
                  </td>
                  <td data-label={t.table.status}>
                    <Badge tone={g.status === "ACTIVE" ? "confirmed" : "neutral"}>{t.status[g.status]}</Badge>
                  </td>
                  <td data-label={t.table.created}>{formatDate(g.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<div className={ui.skeleton} style={{ height: 420 }} aria-label={en.common.loading} />}>
      <Overview />
    </Suspense>
  );
}
