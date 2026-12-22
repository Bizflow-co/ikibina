// The design's "Recent activity" list: a coloured icon, what happened, the amount.
import type { CSSProperties } from "react";
import { formatDate, formatSignedRWF, periodLabel } from "@/lib/format";
import { direction, displayState, type LedgerType } from "@/lib/money";
import { en } from "@/messages/en";
import type { RecentRecord } from "@/server/queries/dashboard";
import { StatusBadge } from "./Badge";
import { BankIcon, BoltIcon, CoinsIcon, ReceiptIcon, TrendIcon } from "./icons";
import styles from "./RecentList.module.css";

const ICON: Record<LedgerType, { Icon: typeof CoinsIcon; tone: string }> = {
  DEPOSIT: { Icon: CoinsIcon, tone: "green" },
  LOAN: { Icon: BankIcon, tone: "blue" },
  REPAYMENT: { Icon: TrendIcon, tone: "teal" },
  AMANDE: { Icon: BoltIcon, tone: "amber" },
  BANK_CHARGE: { Icon: ReceiptIcon, tone: "red" },
  PAYOUT: { Icon: TrendIcon, tone: "purple" },
};

export function RecentList({ items, showMember = true }: { items: RecentRecord[]; showMember?: boolean }) {
  if (items.length === 0) return <p className={styles.empty}>{en.dashboard.activity.empty}</p>;
  return (
    <ul className={styles.list}>
      {items.map((r, i) => {
        const { Icon, tone } = ICON[r.type];
        const state = displayState(r);
        const dir = direction(r.type);
        const sub = [showMember ? r.memberName : null, r.period ? periodLabel(r.period) : null].filter(Boolean).join(" · ");
        return (
          <li key={r.id} className={`${styles.item} rise`} style={{ "--i": i + 2 } as CSSProperties}>
            <span className={`${styles.icon} ${styles[tone]}`}>
              <Icon />
            </span>
            <span className={styles.text}>
              <span className={styles.title}>{en.types[r.type]}</span>
              {sub && <span className={styles.sub}>{sub}</span>}
              {state !== "CONFIRMED" && <StatusBadge state={state} />}
            </span>
            <span className={styles.right}>
              <span className={`${styles.amount} ${state === "CONFIRMED" ? styles[dir] : styles.muted}`}>
                {formatSignedRWF(r.amount, dir)}
              </span>
              <span className={styles.date}>{formatDate(r.occurredOn)}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
