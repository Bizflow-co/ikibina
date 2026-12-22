import type { ReactNode } from "react";
import styles from "./app.module.css";

export default function AppLayout({ children }: { children: ReactNode }) {
  return <main className={styles.page}>{children}</main>;
}
