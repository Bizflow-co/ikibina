"use client";
// A modal form for one money record (payout, repayment, amande payment): period, date,
// amount, how it was paid. Two steps like every money form: fill in, then check a short
// summary before saving (docs/DESIGN.md §7). The server checks everything again.
import { startTransition, useActionState, useEffect, useState, type ReactNode } from "react";
import { formatRWF, parseAmount, periodLabel, toDateInput } from "@/lib/format";
import { en } from "@/messages/en";
import { Modal } from "./Modal";
import { useToast } from "./Toast";
import ui from "./ui.module.css";

const f = en.transactions.form;

export type Period = { id: string; year: number; month: number };
export type FormState = { ok?: boolean; error?: string; fieldErrors?: Partial<Record<string, string>> };
export type FormAction = (prev: FormState, formData: FormData) => Promise<FormState>;

function defaultDate(p: Period | undefined): string {
  const today = new Date();
  if (!p) return toDateInput(today);
  const inPeriod = today.getUTCFullYear() === p.year && today.getUTCMonth() + 1 === p.month;
  return inPeriod ? toDateInput(today) : `${p.year}-${String(p.month).padStart(2, "0")}-01`;
}

/** The newest open period that has started, or the first open one. */
function defaultPeriod(periods: Period[]): string {
  const now = new Date();
  const started = periods.filter((p) => p.year * 12 + p.month <= now.getUTCFullYear() * 12 + now.getUTCMonth() + 1);
  return (started.at(-1) ?? periods[0])?.id ?? "";
}

export function MoneyFormModal({
  title,
  action,
  periods,
  onClose,
  savedText,
  fixedAmount,
  maxHint,
  summary,
  intro,
  children,
  confirmClass = ui.primary,
}: {
  title: string;
  action: FormAction;
  periods: Period[];
  onClose: () => void;
  savedText: string;
  /** Set when the amount cannot be changed, for example a loan payout. */
  fixedAmount?: number;
  /** Shown under the amount, for example what is still to pay. */
  maxHint?: string;
  /** The check-step sentence, from the amount and period chosen. */
  summary: (amount: string, period: string) => string;
  intro?: ReactNode;
  /** Extra fields above the period, for example the member. */
  children?: ReactNode;
  confirmClass?: string;
}) {
  const [state, dispatch, pending] = useActionState(action, {} as FormState);
  const toast = useToast();
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [step, setStep] = useState<"form" | "check">("form");
  const [data, setData] = useState<FormData | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [periodId, setPeriodId] = useState(() => defaultPeriod(periods));
  const [amountText, setAmountText] = useState(fixedAmount ? String(fixedAmount) : "");
  const amount = fixedAmount ?? parseAmount(amountText);
  const period = periods.find((p) => p.id === periodId);

  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    if (!state.ok) setStep("form");
  }

  useEffect(() => {
    if (state.ok) {
      toast(savedText);
      onClose();
    }
  }, [state.ok, toast, onClose, savedText]);

  if (periods.length === 0) {
    return (
      <Modal open onClose={onClose} title={title}>
        <p className={ui.notice}>{f.noOpenPeriod}</p>
      </Modal>
    );
  }

  const fe = state.fieldErrors ?? {};
  const error = localError ?? (state.error || Object.values(fe).find(Boolean) || null);
  const footer =
    step === "form" ? (
      <>
        <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onClose}>
          {en.form.cancel}
        </button>
        <button type="submit" form="money-form" className={`${ui.button} ${ui.primary}`}>
          {f.next}
        </button>
      </>
    ) : (
      <>
        <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={() => setStep("form")} disabled={pending}>
          {f.edit}
        </button>
        <button
          type="button"
          className={`${ui.button} ${confirmClass}`}
          disabled={pending}
          onClick={() => data && startTransition(() => dispatch(data))}
        >
          {pending ? en.form.saving : f.confirmSave}
        </button>
      </>
    );

  return (
    <Modal open onClose={onClose} title={step === "form" ? title : f.confirmTitle} footer={footer}>
      {step === "check" && period && amount && <p>{summary(formatRWF(amount), periodLabel(period))}</p>}
      <form
        id="money-form"
        className={ui.form}
        hidden={step !== "form"}
        noValidate
        onSubmit={(ev) => {
          ev.preventDefault();
          const fd = new FormData(ev.currentTarget);
          if (fd.has("member") && !fd.get("member")) return setLocalError(en.loans.errors.member);
          if (!amount || amount <= 0) return setLocalError(en.form.amountInvalid);
          setLocalError(null);
          setData(fd);
          setStep("check");
        }}
      >
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
        {error && (
          <p className={ui.alert} role="alert">
            {error}
          </p>
        )}
        {intro}
        {children}
        <div className={ui.row}>
          <div className={ui.field}>
            <label htmlFor="mf-period" className={ui.label}>
              {f.period}
            </label>
            <select id="mf-period" name="period" className={ui.input} value={periodId} onChange={(ev) => setPeriodId(ev.target.value)}>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {periodLabel(p)}
                </option>
              ))}
            </select>
          </div>
          <div className={ui.field}>
            <label htmlFor="mf-date" className={ui.label}>
              {f.date}
            </label>
            <input
              id="mf-date"
              name="date"
              type="date"
              className={ui.input}
              key={periodId}
              defaultValue={defaultDate(period)}
              aria-describedby="mf-date-hint"
            />
            <span id="mf-date-hint" className={ui.hint}>
              {f.dateHint}
            </span>
          </div>
        </div>
        {fixedAmount === undefined && (
          <div className={ui.field}>
            <label htmlFor="mf-amount" className={ui.label}>
              {f.amount}
            </label>
            <input
              id="mf-amount"
              name="amount"
              inputMode="numeric"
              autoComplete="off"
              className={ui.input}
              value={amountText}
              onChange={(ev) => setAmountText(ev.target.value)}
              aria-describedby="mf-amount-hint"
            />
            <span id="mf-amount-hint" className={ui.hint} aria-live="polite">
              {amount ? en.form.amountHint(formatRWF(amount)) : (maxHint ?? "")}
            </span>
          </div>
        )}
        <div className={ui.row}>
          <div className={ui.field}>
            <label htmlFor="mf-method" className={ui.label}>
              {f.method}
            </label>
            <select id="mf-method" name="method" className={ui.input} defaultValue="MOBILE_MONEY">
              {(["MOBILE_MONEY", "CASH", "BANK"] as const).map((m) => (
                <option key={m} value={m}>
                  {en.methods[m]}
                </option>
              ))}
            </select>
          </div>
          <div className={ui.field}>
            <label htmlFor="mf-ref" className={ui.label}>
              {f.reference} <span className={ui.optional}>{en.form.optional}</span>
            </label>
            <input id="mf-ref" name="reference" className={ui.input} maxLength={100} />
          </div>
        </div>
        <div className={ui.field}>
          <label htmlFor="mf-note" className={ui.label}>
            {f.note} <span className={ui.optional}>{en.form.optional}</span>
          </label>
          <input id="mf-note" name="note" className={ui.input} maxLength={300} />
        </div>
      </form>
    </Modal>
  );
}

/** A button that asks for a written reason, then runs the action (reject, cancel, waive). */
export function ReasonModal({
  title,
  label,
  hint,
  confirmLabel,
  danger = true,
  action,
  onDone,
  onClose,
  minLength = 3,
}: {
  title: string;
  label: string;
  hint?: string;
  confirmLabel: string;
  danger?: boolean;
  action: (reason: string) => Promise<{ ok: boolean; error?: string }>;
  onDone: () => void;
  onClose: () => void;
  minLength?: number;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const run = async () => {
    if (reason.trim().length < minLength) return setError(en.loans.errors.reasonRequired);
    setPending(true);
    const result = await action(reason.trim());
    setPending(false);
    if (result.ok) onDone();
    else setError(result.error ?? en.loans.errors.unknown);
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onClose} disabled={pending}>
            {en.form.cancel}
          </button>
          <button type="button" className={`${ui.button} ${danger ? ui.danger : ui.primary}`} onClick={run} disabled={pending}>
            {pending ? en.form.saving : confirmLabel}
          </button>
        </>
      }
    >
      <div className={ui.form}>
        {error && (
          <p className={ui.alert} role="alert">
            {error}
          </p>
        )}
        <div className={ui.field}>
          <label htmlFor="reason" className={ui.label}>
            {label}
          </label>
          <textarea
            id="reason"
            className={ui.input}
            rows={3}
            maxLength={300}
            value={reason}
            onChange={(ev) => setReason(ev.target.value)}
            aria-describedby={hint ? "reason-hint" : undefined}
          />
          {hint && (
            <span id="reason-hint" className={ui.hint}>
              {hint}
            </span>
          )}
        </div>
      </div>
    </Modal>
  );
}
