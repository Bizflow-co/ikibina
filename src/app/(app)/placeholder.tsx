// The narrow frame used by /orgs.
import type { ReactNode } from "react";
import { en } from "@/messages/en";
import styles from "./app.module.css";

/** A narrow centred page, used by /orgs. */
export function NarrowPage({ children }: { children: ReactNode }) {
  return <main className={styles.page}>{children}</main>;
}

export function PageSkeleton() {
  return <div className={styles.skeleton} aria-label={en.common.loading} />;
}
