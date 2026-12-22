import type { Metadata } from "next";
import { Suspense } from "react";
import { Badge } from "@/components/Badge";
import { PageHeader } from "@/components/PageHeader";
import ui from "@/components/ui.module.css";
import { formatRWF } from "@/lib/format";
import { en } from "@/messages/en";
import { listPlans } from "@/server/queries/admin";
import { EditPlanButton } from "../admin-forms";
import styles from "../admin.module.css";

export const metadata: Metadata = { title: en.superAdmin.plans.title };

const t = en.superAdmin.plans;

async function Plans() {
  const plans = await listPlans();
  return (
    <section className={styles.tableCard} aria-label={t.title}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{t.name}</th>
            <th scope="col" className={styles.num}>
              {t.price}
            </th>
            <th scope="col" className={styles.num}>
              {t.maxMembers}
            </th>
            <th scope="col">{en.superAdmin.table.caption}</th>
            <th scope="col">
              <span className="visually-hidden">{t.edit}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {plans.map((p) => (
            <tr key={p.id}>
              <td>
                <span className={styles.name}>{p.name}</span> {!p.active && <Badge>{t.inactive}</Badge>}
              </td>
              <td data-label={t.price} className={`${styles.num} ${ui.money}`}>
                {formatRWF(p.pricePerMonth)}
              </td>
              <td data-label={t.maxMembers} className={`${styles.num} tabular`}>
                {p.maxMembers ?? t.noLimit}
              </td>
              <td data-label={en.superAdmin.table.caption}>{t.groups(p.groups)}</td>
              <td data-label="">
                <EditPlanButton plan={p} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function PlansPage() {
  return (
    <>
      <PageHeader title={t.title} sub={t.intro} />
      <Suspense fallback={<div className={ui.skeleton} style={{ height: 240 }} aria-label={en.common.loading} />}>
        <Plans />
      </Suspense>
    </>
  );
}
