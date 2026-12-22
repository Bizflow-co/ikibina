import styles from "./StatCard.module.css";

type Accent = "primary" | "green" | "amber" | "gold" | "red";

/** A number card. The value is already formatted (formatRWF). */
export function StatCard({
  label,
  value,
  sub,
  accent = "primary",
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: Accent;
}) {
  return (
    <div className={`${styles.card} ${styles[accent]}`}>
      <p className={styles.label}>{label}</p>
      <p className={`${styles.value} tabular`}>{value}</p>
      {sub && <p className={styles.sub}>{sub}</p>}
    </div>
  );
}

export function StatGrid({ children }: { children: React.ReactNode }) {
  return <div className={styles.grid}>{children}</div>;
}
