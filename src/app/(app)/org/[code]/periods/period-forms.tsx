"use client";
// Buttons of the Periods page. The server checks every rule again.
import { useState } from "react";
import { Modal } from "@/components/Modal";
import { MoneyFormModal, ReasonModal, type Period } from "@/components/MoneyForm";
import { useToast } from "@/components/Toast";
import ui from "@/components/ui.module.css";
import { formatRWF } from "@/lib/format";
import { en } from "@/messages/en";
import { closeCycleAction, closePeriod, recordPayout, reopenPeriod } from "@/server/periods";
import styles from "./periods.module.css";

const t = en.periods;

/** Opens a modal; a new key each time gives a fresh form. */
function useOpen() {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return {
    open,
    key,
    show: () => {
      setKey((k) => k + 1);
      setOpen(true);
    },
    hide: () => setOpen(false),
  };
}

/** A small hook for a one-click action: pending, error and a toast when it works. */
function useRun(action: () => Promise<{ ok: boolean; error?: string }>, done: string, after?: () => void) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setPending(true);
    setError(null);
    const result = await action();
    setPending(false);
    if (result.ok) {
      toast(done);
      after?.();
    } else setError(result.error ?? t.errors.unknown);
  };
  return { run, pending, error, setError };
}

// ─── Close a month ──────────────────────────────────────────────────────

/** Shows the preview (rendered on the server and passed as children), then closes. */
export function ClosePeriodButton({
  code,
  periodId,
  month,
  blocked,
  children,
}: {
  code: string;
  periodId: string;
  month: string;
  /** True when there are pending records: the preview shows, but closing is refused. */
  blocked: boolean;
  children: React.ReactNode;
}) {
  const m = useOpen();
  const r = useRun(() => closePeriod(code, periodId), t.close.done, m.hide);
  return (
    <>
      <button type="button" className={`${ui.button} ${ui.primary}`} onClick={() => (r.setError(null), m.show())}>
        {t.close.button}
      </button>
      {m.open && (
        <Modal
          key={m.key}
          open
          onClose={m.hide}
          title={t.close.title(month)}
          footer={
            <>
              <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={m.hide} disabled={r.pending}>
                {en.form.cancel}
              </button>
              <button type="button" className={`${ui.button} ${ui.primary}`} onClick={r.run} disabled={r.pending || blocked}>
                {r.pending ? en.form.saving : t.close.confirm}
              </button>
            </>
          }
        >
          {r.error && (
            <p className={ui.alert} role="alert">
              {r.error}
            </p>
          )}
          {children}
        </Modal>
      )}
    </>
  );
}

// ─── Reopen a month ─────────────────────────────────────────────────────

export function ReopenButton({ code, periodId, month }: { code: string; periodId: string; month: string }) {
  const m = useOpen();
  const toast = useToast();
  return (
    <>
      <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={m.show}>
        {t.reopen.button}
        <span className="visually-hidden"> {month}</span>
      </button>
      {m.open && (
        <ReasonModal
          key={m.key}
          title={t.reopen.title(month)}
          label={t.reopen.reason}
          hint={t.reopen.hint}
          confirmLabel={t.reopen.confirm}
          action={(reason) => reopenPeriod(code, periodId, reason)}
          onDone={() => {
            toast(t.reopen.done);
            m.hide();
          }}
          onClose={m.hide}
        />
      )}
    </>
  );
}

// ─── Close the cycle ────────────────────────────────────────────────────

/** The preview is on the page; this asks the admin to tick that they checked it. */
export function CloseCycleForm({ code, cycleId, ready }: { code: string; cycleId: string; ready: boolean }) {
  const [checked, setChecked] = useState(false);
  const r = useRun(() => closeCycleAction(code, cycleId), t.cycle.done);
  return (
    <div className={ui.form}>
      {r.error && (
        <p className={ui.alert} role="alert">
          {r.error}
        </p>
      )}
      <label className={`${ui.label} ${styles.check}`}>
        <input type="checkbox" checked={checked} onChange={(ev) => setChecked(ev.target.checked)} disabled={!ready} />
        {t.cycle.confirmCheck}
      </label>
      <div>
        <button type="button" className={`${ui.button} ${ui.danger}`} onClick={r.run} disabled={!ready || !checked || r.pending}>
          {r.pending ? en.form.saving : t.cycle.confirm}
        </button>
      </div>
    </div>
  );
}

// ─── Payouts ────────────────────────────────────────────────────────────

export function PayoutButton({
  code,
  share,
  periods,
}: {
  code: string;
  share: { id: string; name: string; amount: number };
  periods: Period[];
}) {
  const m = useOpen();
  return (
    <>
      <button type="button" className={`${ui.button} ${ui.primary}`} onClick={m.show}>
        {t.payouts.button}
        <span className="visually-hidden">: {share.name}</span>
      </button>
      {m.open && (
        <MoneyFormModal
          key={m.key}
          title={t.payouts.formTitle(share.name)}
          action={recordPayout.bind(null, code, share.id)}
          periods={periods}
          onClose={m.hide}
          savedText={t.payouts.saved}
          fixedAmount={share.amount}
          intro={<p>{t.payouts.intro(formatRWF(share.amount))}</p>}
          summary={(amount, period) => en.transactions.form.confirmText(en.types.PAYOUT, amount, share.name, period)}
        />
      )}
    </>
  );
}
