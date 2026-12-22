import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { en } from "@/messages/en";
import { MIN_PASSWORD_LENGTH } from "@/server/auth";
import { prisma } from "@/server/db";
import { findInvite } from "@/server/invite-core";
import styles from "../../auth.module.css";
import { InviteForm } from "./invite-form";

export const metadata: Metadata = { title: en.invite.pageTitle, robots: { index: false } };

const t = en.invite;

async function InviteBody({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Public page: the secret token is the permission. Only its hash is in the database.
  const { state, invite } = await findInvite(prisma, token, new Date());

  if (state !== "ok" || !invite) {
    return (
      <>
        <p className={styles.notice} role="status">
          {t.states[state === "ok" ? "missing" : state]}
        </p>
        <Link href="/login" className={`${styles.submit} ${styles.linkButton}`}>
          {t.goToLogin}
        </Link>
      </>
    );
  }

  return (
    <>
      <p className={styles.intro}>{t.intro(invite.membership.user.name, invite.organisation.name)}</p>
      <InviteForm token={token} minLength={MIN_PASSWORD_LENGTH} />
    </>
  );
}

export default function InvitePage({ params }: PageProps<"/invite/[token]">) {
  return (
    <div className={styles.card}>
      <div className={styles.cardBody}>
        <h1 className={styles.heading}>{t.heading}</h1>
        <Suspense fallback={<div className={styles.skeleton} aria-label={en.common.loading} />}>
          <InviteBody params={params} />
        </Suspense>
      </div>
    </div>
  );
}
