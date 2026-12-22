import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignOutButton } from "@/components/SignOutButton";
import { en } from "@/messages/en";
import { isOrgAdmin } from "@/server/access-policy";
import { listMyMemberships, requireUser } from "@/server/access";
import styles from "../app.module.css";
import { NarrowPage, PageSkeleton } from "../placeholder";
import { CreateGroupButton } from "./create-group";

export const metadata: Metadata = { title: en.orgs.pageTitle };

const t = en.orgs;

async function GroupList() {
  const user = await requireUser();
  if (user.isSuperAdmin) redirect("/admin");
  // Only this user's own groups.
  const memberships = await listMyMemberships(user.id);

  if (memberships.length === 0) {
    return <p className={styles.card}>{t.empty}</p>;
  }
  return (
    <ul className={styles.list}>
      {memberships.map(({ role, organisation }) => (
        <li key={organisation.code}>
          <Link
            className={styles.groupLink}
            href={isOrgAdmin(role) ? `/org/${organisation.code}` : `/my/${organisation.code}`}
          >
            <span>{organisation.name}</span>
            <span className={styles.role}>{t.roles[role]}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function OrgsPage() {
  return (
    <NarrowPage>
      <div className={styles.top}>
        <h1 className={styles.heading}>{t.heading}</h1>
        <div className={styles.topActions}>
          <CreateGroupButton />
          <SignOutButton />
        </div>
      </div>
      <Suspense fallback={<PageSkeleton />}>
        <GroupList />
      </Suspense>
    </NarrowPage>
  );
}
