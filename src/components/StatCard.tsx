import type { CSSProperties, ReactNode } from "react";
import { CountUp, type CountFormat } from "./CountUp";
import styles from "./StatCard.module.css";

type Accent = "primary" | "green" | "amber" | "gold" | "red" | "purple";

/**
 * A number card with a coloured top edge. Pass `amount` to count up from 0, or
 * `value` for text that is already formatted (or a dash when there is no number).
 */
export function StatCard({
  label,
  value,
  amount,
  format = "rwf",
  sub,
  chip,
  icon,
  accent = "primary",
  index = 0,
}: {
  label: string;
  value?: string;
  amount?: number;
  format?: CountFormat;
  sub?: string;
  /** A short green note under the number, for example "All active". */
  chip?: string;
  icon?: ReactNode;
  accent?: Accent;
  /** Position in the row, so the cards appear one after another. */
  index?: number;
}) {
  return (
    <div className={`${styles.card} ${styles[accent]} rise`} style={{ "--i": index } as CSSProperties}>
      {icon && <span className={styles.icon}>{icon}</span>}
      <p className={styles.label}>{label}</p>
      <p className={`${styles.value} tabular`}>
        {amount !== undefined ? <CountUp value={amount} format={format} /> : value}
      </p>
      {sub && <p className={styles.sub}>{sub}</p>}
      {chip && <p className={styles.chip}>{chip}</p>}
    </div>
  );
}

export function StatGrid({ children, columns = 4 }: { children: ReactNode; columns?: 3 | 4 | 5 }) {
  return <div className={`${styles.grid} ${styles[`cols${columns}`]}`}>{children}</div>;
}
