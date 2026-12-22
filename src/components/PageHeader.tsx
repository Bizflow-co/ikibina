import styles from "./PageHeader.module.css";

/** The white top bar: page title, a short line under it, a badge and the main buttons. */
export function PageHeader({
  title,
  sub,
  badge,
  actions,
}: {
  title: string;
  sub?: string;
  /** A small blue pill, for example "Period 4 / 12". */
  badge?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className={styles.header}>
      <div className={styles.text}>
        <h1 className={styles.title}>{title}</h1>
        {sub && <p className={styles.sub}>{sub}</p>}
      </div>
      {(badge || actions) && (
        <div className={styles.actions}>
          {badge && <span className={styles.badge}>{badge}</span>}
          {actions}
        </div>
      )}
    </header>
  );
}
