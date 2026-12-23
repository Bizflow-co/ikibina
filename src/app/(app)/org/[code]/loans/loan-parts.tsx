// Pieces shared by the group's loans page and a member's own loans page.
import type { ReactNode } from "react";
import { Badge } from "@/components/Badge";
import ui from "@/components/ui.module.css";
import type { LoanRequestStatus } from "@/generated/prisma/enums";
import type { LoanMonthResult } from "@/lib/money";
import { formatDate, formatRWF, periodLabel } from "@/lib/format";
import { en } from "@/messages/en";
import { boardDecides } from "@/server/loan-policy";
import styles from "./loans.module.css";

const t = en.loans;

const TONE = {
  PENDING: "pending",
  APPROVED: "info",
  PAID_OUT: "confirmed",
  REJECTED: "rejected",
  CANCELLED: "neutral",
} as const satisfies Record<LoanRequestStatus, string>;

export function RequestStatus({ status }: { status: LoanRequestStatus }) {
  return <Badge tone={TONE[status]}>{t.requests.status[status]}</Badge>;
}

/** The shape `requestSelect` in queries/loans.ts gives. */
export interface RequestRow {
  id: string;
  amount: number;
  purpose: string | null;
  status: LoanRequestStatus;
  requestedAt: Date;
  chairmanApprovedAt: Date | null;
  treasurerApprovedAt: Date | null;
  boardNote: string | null;
  decisionNote: string | null;
  membershipId: string;
  membership: { role: Parameters<typeof boardDecides>[0]; user: { name: string } };
  chairmanApprovedBy: { name: string } | null;
  treasurerApprovedBy: { name: string } | null;
  decidedBy: { name: string } | null;
}

/** Who has approved so far. Text, not only colour. */
function Approvals({ r }: { r: RequestRow }) {
  const rq = t.requests;
  if (boardDecides(r.membership.role)) {
    const by = r.chairmanApprovedBy ?? r.treasurerApprovedBy;
    return (
      <p className={styles.approvals}>
        <span>
          <strong>{rq.board}:</strong> {by ? rq.approvedBy(by.name) : rq.waiting}
        </span>
        {r.boardNote && <span className={styles.meta}>“{r.boardNote}”</span>}
      </p>
    );
  }
  return (
    <p className={styles.approvals}>
      <span>
        <strong>{rq.chairman}:</strong> {r.chairmanApprovedBy ? rq.approvedBy(r.chairmanApprovedBy.name) : rq.waiting}
      </span>
      <span>
        <strong>{rq.treasurer}:</strong> {r.treasurerApprovedBy ? rq.approvedBy(r.treasurerApprovedBy.name) : rq.waiting}
      </span>
    </p>
  );
}

export function RequestList({
  requests,
  showName,
  actions,
}: {
  requests: RequestRow[];
  showName: boolean;
  actions: (r: RequestRow) => ReactNode;
}) {
  if (requests.length === 0) return <p className={ui.empty}>{t.requests.empty}</p>;
  return (
    <ul className={styles.list}>
      {requests.map((r) => {
        const buttons = actions(r);
        return (
          <li key={r.id} className={styles.item}>
            <div className={styles.itemTop}>
              <span>
                {showName && <span className={styles.itemName}>{r.membership.user.name} · </span>}
                <span className={`${styles.itemAmount} tabular`}>{formatRWF(r.amount)}</span>
              </span>
              <RequestStatus status={r.status} />
            </div>
            <p className={styles.meta}>
              {t.requests.requested(formatDate(r.requestedAt))}
              {r.purpose ? ` · ${r.purpose}` : ""}
            </p>
            {(r.status === "PENDING" || r.status === "APPROVED" || r.status === "PAID_OUT") && <Approvals r={r} />}
            {r.decisionNote && (r.status === "REJECTED" || r.status === "CANCELLED") && (
              <p className={styles.meta}>
                {r.decidedBy ? `${r.decidedBy.name}: ` : ""}“{r.decisionNote}”
              </p>
            )}
            {buttons && <div className={styles.itemActions}>{buttons}</div>}
          </li>
        );
      })}
    </ul>
  );
}

/** Month-by-month loan account. Months not started yet are not shown. */
export function HistoryTable({ months }: { months: (LoanMonthResult & { period: { year: number; month: number } })[] }) {
  const h = t.history;
  const active = months.filter((m) => m.loansOut || m.repayment || m.base || m.interest || m.balance || m.amande);
  if (active.length === 0) return <p className={ui.empty}>{h.empty}</p>;
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{h.period}</th>
            <th scope="col" className={styles.num}>{h.loan}</th>
            <th scope="col" className={styles.num}>{h.interest}</th>
            <th scope="col" className={styles.num}>{h.repaid}</th>
            <th scope="col" className={styles.num}>{h.interestPaid}</th>
            <th scope="col" className={styles.num}>{h.balance}</th>
            <th scope="col" className={styles.num}>{h.amande}</th>
          </tr>
        </thead>
        <tbody className="tabular">
          {active.map((m) => (
            <tr key={`${m.period.year}-${m.period.month}`}>
              <th scope="row">{periodLabel(m.period)}</th>
              <td className={styles.num}>{m.loansOut ? formatRWF(m.loansOut) : "—"}</td>
              <td className={styles.num}>{m.interest ? formatRWF(m.interest) : "—"}</td>
              <td className={styles.num}>{m.repayment ? formatRWF(m.repayment) : "—"}</td>
              <td className={styles.num}>{m.interestPaid ? formatRWF(m.interestPaid) : "—"}</td>
              <td className={styles.num}>{formatRWF(m.balance)}</td>
              <td className={styles.num}>{m.amande ? formatRWF(m.amande) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
