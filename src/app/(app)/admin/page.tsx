import type { Metadata } from "next";
import { Suspense } from "react";
import { Badge } from "@/components/Badge";
import { LockIcon } from "@/components/icons";
import { PageHeader } from "@/components/PageHeader";
import { StatCard } from "@/components/StatCard";
import ui from "@/components/ui.module.css";
import { formatDate, formatRWF } from "@/lib/format";
import { sumRwf } from "@/lib/money";
import { en } from "@/messages/en";
import { listGroups, listPlans } from "@/server/queries/admin";
import { GroupPlanSelect, RegisterGroupButton } from "./admin-forms";
import styles from "./admin.module.css";

export const metadata: Metadata = { title: en.superAdmin.overviewTitle };

const t = en.superAdmin;

async function Overview() {
  // listGroups and listPlans both check requireSuperAdmin.
  const [groups, plans] = await Promise.all([listGroups(), listPlans()]);
  const activeGroups = groups.filter((g) => g.status === "ACTIVE").length;
  const offered = plans.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name, maxMembers: p.maxMembers }));

  return (
    <>
      <PageHeader title={t.overviewTitle} actions={<RegisterGroupButton plans={offered} />} />
      <p className={styles.scope}>
        <LockIcon />
        <span>{t.scope}</span>
      </p>

      <div className={styles.cards}>
        <StatCard
          label={t.cards.groups}
          value={String(groups.length)}
          sub={t.cards.groupsSub(activeGroups, groups.length - activeGroups)}
          accent="primary"
        />
        <StatCard
          label={t.cards.members}
          value={String(groups.reduce((n, g) => n + g.activeMembers, 0))}
          sub={t.cards.membersSub}
          accent="gold"
        />
        <StatCard
          label={t.cards.savings}
          value={formatRWF(sumRwf(groups.map((g) => g.savingsHeld), "savings held"))}
          sub={t.cards.savingsSub}
          accent="green"
        />
      </div>

      <section className={styles.tableCard} aria-labelledby="groups-heading">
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
