// "(auth)" is a route group: a folder in brackets groups pages under one layout
// without adding to the address. So this layout wraps /login and /invite/... only.
import type { ReactNode } from "react";
import Link from "next/link";
import { en } from "@/messages/en";
import styles from "./auth.module.css";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className={styles.page}>
      <div className={styles.wrap}>
        <div className={styles.brand}>
          <Link href="/" className={styles.brandLogo}>
            <span className={styles.logoCircle} aria-hidden="true">
              IK
            </span>
            <span className={styles.brandName}>{en.appName}</span>
          </Link>
          <p className={styles.brandSub}>{en.tagline}</p>
        </div>
        {children}
        <div className={styles.back}>
          <Link href="/">
            <span aria-hidden="true">←&nbsp;</span>
            {en.backToWebsite}
          </Link>
        </div>
      </div>
    </main>
  );
}
