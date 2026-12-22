"use client";
// The record drawer: details, plus confirm, reject and reverse.
// The buttons shown here are only a convenience; the server actions check again.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ClosedPeriodBadge, StatusBadge } from "@/components/Badge";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import ui from "@/components/ui.module.css";
import type { Role } from "@/generated/prisma/enums";
import { direction, displayState } from "@/lib/money";
import { formatDate, formatSignedRWF, periodLabel } from "@/lib/format";
import { en } from "@/messages/en";
import type { TransactionDetail } from "@/server/queries/transactions";
import { confirmTransaction, rejectTransaction, reverseTransaction } from "@/server/transactions";
import styles from "./transactions.module.css";

const t = en.transactions;
const d = t.detail;

function withTx(href: string, id: string) {
  return `${href}${href.includes("?") ? "&" : "?"}tx=${id}`;
}

export function TransactionDrawer({
  code,
  detail,
  role,
  closeHref,
}: {
  code: string;
  detail: TransactionDetail | null;
  role: Role;
  closeHref: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [mode, setMode] = useState<"view" | "reject" | "reverse">("view");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const close = () => router.replace(closeHref, { scroll: false });

  if (!detail) {
    return (
      <Modal open onClose={close} title={d.title}>
        <p className={ui.empty}>{d.notFound}</p>
      </Modal>
    );
  }

  const state = displayState(detail);
  const dir = direction(detail.type);
  const periodOpen = detail.period.status === "OPEN";
  const isTreasurer = role === "TREASURER";
  const isAdmin = role === "TREASURER" || role === "CHAIRMAN";

  const run = (fn: () => Promise<{ ok: boolean; error?: string; reversalId?: string }>, done: string) =>
    startTransition(async () => {
      setError(null);
      const result = await fn();
      if (!result.ok) {
        setError(result.error ?? t.errors.unknown);
        return;
      }
      toast(done);
      setMode("view");
      setReason("");
      router.replace(result.reversalId ? withTx(closeHref, result.reversalId) : closeHref, { scroll: false });
    });

  const needsReason = mode === "reject" || mode === "reverse";
  const footer = needsReason ? (
    <>
      <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={() => setMode("view")} disabled={busy}>
        {en.form.cancel}
      </button>
      <button
        type="button"
        className={`${ui.button} ${ui.danger}`}
        disabled={busy}
        onClick={() =>
          reason.trim().length < 3
            ? setError(d.reasonRequired)
            : mode === "reject"
              ? run(() => rejectTransaction(code, detail.id, reason), t.toast.rejected)
              : run(() => reverseTransaction(code, detail.id, reason), t.toast.reversed)
        }
      >
        {busy ? en.form.saving : mode === "reject" ? d.reject : d.reverse}
      </button>
    </>
  ) : state === "PENDING" && periodOpen && isTreasurer ? (
    <>
      <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={() => setMode("reject")} disabled={busy}>
        {d.reject}
      </button>
      <button
        type="button"
        className={`${ui.button} ${ui.primary}`}
        onClick={() => run(() => confirmTransaction(code, detail.id), t.toast.confirmed)}
        disabled={busy}
      >
        {busy ? en.form.saving : d.confirm}
      </button>
    </>
  ) : state === "CONFIRMED" && periodOpen && isAdmin ? (
    <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={() => setMode("reverse")}>
      {d.reverse}
    </button>
  ) : undefined;

  return (
    <Modal open onClose={close} title={`${en.types[detail.type]} · ${detail.memberName ?? t.table.group}`} footer={footer}>
      <div className={styles.detail}>
        <p className={`${styles.detailAmount} ${ui.money} ${dir === "in" ? ui.moneyIn : ui.moneyOut}`}>
          {formatSignedRWF(detail.amount, dir)}
        </p>
        <div className={ui.actions}>
          <StatusBadge state={state} />
          {!periodOpen && <ClosedPeriodBadge />}
        </div>

        {error && (
          <p className={ui.alert} role="alert">
            {error}
          </p>
        )}

        {needsReason && (
          <div className={ui.field}>
            <label htmlFor="tx-reason" className={ui.label}>
              {mode === "reject" ? d.rejectReason : d.reverseReason}
            </label>
            <textarea
              id="tx-reason"
              className={ui.input}
              rows={3}
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-describedby={mode === "reverse" ? "tx-reason-hint" : undefined}
            />
            {mode === "reverse" && (
              <span id="tx-reason-hint" className={ui.hint}>
                {d.reverseHint}
              </span>
            )}
          </div>
        )}

        {state === "PENDING" && periodOpen && !isTreasurer && <p className={ui.notice}>{d.onlyTreasurer}</p>}
        {state === "CONFIRMED" && !periodOpen && <p className={ui.notice}>{d.closedPeriod}</p>}

        <dl className={styles.facts}>
          <div>
            <dt>{t.table.date}</dt>
            <dd>{formatDate(detail.occurredOn)}</dd>
          </div>
          <div>
            <dt>{t.table.period}</dt>
            <dd>{periodLabel(detail.period)}</dd>
          </div>
          <div>
            <dt>{d.method}</dt>
            <dd>{en.methods[detail.paymentMethod]}</dd>
          </div>
          {detail.reference && (
            <div>
              <dt>{d.reference}</dt>
              <dd>{detail.reference}</dd>
            </div>
          )}
          <div>
            <dt>{d.recordedBy}</dt>
            <dd>
              {detail.recordedBy}, {formatDate(detail.recordedAt)}
            </dd>
          </div>
          {detail.confirmedBy && (
            <div>
              <dt>{d.confirmedBy}</dt>
              <dd>{detail.confirmedBy}</dd>
            </div>
          )}
          {detail.note && (
            <div>
              <dt>{d.note}</dt>
              <dd>{detail.note}</dd>
            </div>
          )}
          {detail.rejectedReason && (
            <div>
              <dt>{d.rejectedReason}</dt>
              <dd>{detail.rejectedReason}</dd>
            </div>
          )}
          {detail.reversesId && (
            <div>
              <dt>{d.reverses}</dt>
              <dd>
                <Link href={withTx(closeHref, detail.reversesId)} replace scroll={false}>
                  {d.openLinked}
                </Link>
              </dd>
            </div>
          )}
          {detail.reversedById && (
            <div>
              <dt>{d.reversedBy}</dt>
              <dd>
                <Link href={withTx(closeHref, detail.reversedById)} replace scroll={false}>
                  {d.openLinked}
                </Link>
              </dd>
            </div>
          )}
        </dl>
      </div>
    </Modal>
  );
}
