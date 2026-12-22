import type { CSSProperties, ReactNode } from "react";
import styles from "./Panel.module.css";

/** A white card with a title row, like the design's chart and list boxes. */
export function Panel({
  title,
  sub,
  action,
  children,
  flush = false,
  index = 0,
  className = "",
}: {
  title: string;
  sub?: string;
  action?: ReactNode;
  children: ReactNode;
  /** No padding around the body, for lists that run edge to edge. */
  flush?: boolean;
  index?: number;
  className?: string;
}) {
  return (
    <section className={`${styles.panel} rise ${className}`} style={{ "--i": index } as CSSProperties}>
      <header className={styles.head}>
        <div>
          <h2 className={styles.title}>{title}</h2>
          {sub && <p className={styles.sub}>{sub}</p>}
        </div>
        {action}
      </header>
      <div className={flush ? undefined : styles.body}>{children}</div>
    </section>
  );
}

/** Two columns from 1024px: a wide one and a narrow one. */
export function PanelRow({ children }: { children: ReactNode }) {
  return <div className={styles.row}>{children}</div>;
}
