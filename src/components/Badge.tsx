// A status badge: always text, never colour alone (docs/DESIGN.md §6).
import type { DisplayState } from "@/lib/money";
import { en } from "@/messages/en";
import { LockIcon } from "./icons";
import styles from "./Badge.module.css";

type Tone = "pending" | "confirmed" | "rejected" | "reversed" | "neutral" | "info";

const TONE: Record<DisplayState, Tone> = {
  PENDING: "pending",
  CONFIRMED: "confirmed",
  REJECTED: "rejected",
  REVERSED: "reversed",
  REVERSAL: "neutral",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={`${styles.badge} ${styles[tone]}`}>{children}</span>;
}

export function StatusBadge({ state }: { state: DisplayState }) {
  return <Badge tone={TONE[state]}>{en.states[state]}</Badge>;
}

export function ClosedPeriodBadge() {
  return (
    <Badge tone="neutral">
      <LockIcon size={14} />
      {en.states.CLOSED_PERIOD}
    </Badge>
  );
}
