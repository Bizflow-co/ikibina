// Temporary page body for routes that get their real design in later steps.
import type { ReactNode } from "react";
import { SignOutButton } from "@/components/SignOutButton";
import { en } from "@/messages/en";
import styles from "./app.module.css";

export function Placeholder({ heading, userName, children }: { heading: string; userName: string; children?: ReactNode }) {
  return (
    <>
      <div className={styles.top}>
        <div>
          <h1 className={styles.heading}>{heading}</h1>
          <p className={styles.muted}>{en.common.signedInAs(userName)}</p>
        </div>
        <SignOutButton />
      </div>
      <div className={styles.card}>
        {children}
        <p className={styles.muted}>{en.common.comingSoon}</p>
      </div>
    </>
  );
}

export function PageSkeleton() {
  return <div className={styles.skeleton} aria-label={en.common.loading} />;
}
