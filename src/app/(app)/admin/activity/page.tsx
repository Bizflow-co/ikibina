import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import ui from "@/components/ui.module.css";
import { formatDate } from "@/lib/format";
import { en } from "@/messages/en";
import { listActivity } from "@/server/queries/admin";
import styles from "../admin.module.css";

export const metadata: Metadata = { title: en.superAdmin.activity.title };

const t = en.superAdmin.activity;

async function Activity() {
  const rows = await listActivity();
  if (rows.length === 0) return <p className={`${ui.card} ${ui.empty}`}>{t.empty}</p>;
  return (
    <section className={styles.tableCard} aria-label={t.title}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{t.event}</th>
            <th scope="col">{t.group}</th>
            <th scope="col">{t.date}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className={styles.name}>{t.actions[r.action]}</td>
              <td data-label={t.group}>{r.groupName ?? t.platform}</td>
              <td data-label={t.date}>{formatDate(r.createdAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export default function ActivityPage() {
  return (
    <>
      <PageHeader title={t.title} sub={t.intro} />
      <Suspense fallback={<div className={ui.skeleton} style={{ height: 240 }} aria-label={en.common.loading} />}>
        <Activity />
      </Suspense>
    </>
  );
}
