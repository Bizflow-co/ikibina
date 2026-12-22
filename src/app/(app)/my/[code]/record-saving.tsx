"use client";
// "Record a saving" for a member's own saving. The server always uses the member's
// own membership and saves it as pending, whatever the form says (server/transactions.ts).
import { startTransition, useActionState, useEffect, useState } from "react";
import { PlusIcon } from "@/components/icons";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import ui from "@/components/ui.module.css";
import { formatRWF, parseAmount, periodLabel, toDateInput } from "@/lib/format";
import { en } from "@/messages/en";
import { recordMySaving, type RecordState } from "@/server/transactions";

const f = en.transactions.form;
const m = en.dashboard.my.form;

type Period = { id: string; year: number; month: number };

export function RecordSavingButton({ code, periods, light = false }: { code: string; periods: Period[]; light?: boolean }) {
  const [open, setOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  return (
    <>
      <button
        type="button"
        className={`${ui.button} ${light ? ui.secondary : ui.green}`}
        onClick={() => {
          setFormKey((k) => k + 1);
          setOpen(true);
        }}
      >
        <PlusIcon />
        {en.dashboard.my.recordSaving}
      </button>
      {open && <SavingModal key={formKey} code={code} periods={periods} onClose={() => setOpen(false)} />}
    </>
  );
}

function defaultDate(p: Period | undefined): string {
  const today = new Date();
  if (!p) return toDateInput(today);
  const inPeriod = today.getUTCFullYear() === p.year && today.getUTCMonth() + 1 === p.month;
  return inPeriod ? toDateInput(today) : `${p.year}-${String(p.month).padStart(2, "0")}-01`;
}

function SavingModal({ code, periods, onClose }: { code: string; periods: Period[]; onClose: () => void }) {
  const [state, dispatch, pending] = useActionState(recordMySaving.bind(null, code), {} as RecordState);
  const toast = useToast();
  // One key per open form: if it is sent twice, the server saves it once.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [step, setStep] = useState<"form" | "check">("form");
  const [data, setData] = useState<FormData | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [periodId, setPeriodId] = useState(periods[0]?.id ?? "");
  const [amountText, setAmountText] = useState("");
  const amount = parseAmount(amountText);
  const period = periods.find((p) => p.id === periodId);

  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    if (!state.ok) setStep("form");
  }

  useEffect(() => {
    if (state.ok) {
      toast(en.transactions.toast.saved);
      onClose();
    }
  }, [state.ok, toast, onClose]);

  if (periods.length === 0) {
    return (
      <Modal open onClose={onClose} title={m.title}>
        <p className={ui.notice}>{f.noOpenPeriod}</p>
      </Modal>
    );
  }

  const fe = state.fieldErrors ?? {};
  const footer =
    step === "form" ? (
      <>
        <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onClose}>
          {en.form.cancel}
        </button>
        <button type="submit" form="saving-form" className={`${ui.button} ${ui.primary}`}>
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
          className={`${ui.button} ${ui.green}`}
          disabled={pending}
          onClick={() => data && startTransition(() => dispatch(data))}
        >
          {pending ? en.form.saving : f.confirmSave}
        </button>
      </>
    );

  return (
    <Modal open onClose={onClose} title={step === "form" ? m.title : f.confirmTitle} footer={footer}>
      {step === "check" && period && amount && (
        <div className={ui.form}>
          {state.error && (
            <p className={ui.alert} role="alert">
              {state.error}
            </p>
          )}
          <p>{f.confirmText(en.types.DEPOSIT, formatRWF(amount), "", periodLabel(period))}</p>
          <p className={ui.notice}>{m.note}</p>
        </div>
      )}

      <form
        id="saving-form"
        className={ui.form}
        hidden={step !== "form"}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!amount || amount <= 0) return setLocalError(en.form.amountInvalid);
          if (!period) return setLocalError(en.transactions.errors.period);
          setLocalError(null);
          setData(new FormData(e.currentTarget));
          setStep("check");
        }}
      >
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
        {(localError || state.error) && (
          <p className={ui.alert} role="alert">
            {localError ?? state.error}
          </p>
        )}
        <p className={ui.hint}>{m.note}</p>

        <div className={ui.row}>
          <div className={ui.field}>
            <label htmlFor="sv-period" className={ui.label}>
              {f.period}
            </label>
            <select id="sv-period" name="period" className={ui.input} value={periodId} onChange={(e) => setPeriodId(e.target.value)}>
              {periods.map((p) => (
                <option key={p.id} value={p.id}>
                  {periodLabel(p)}
                </option>
              ))}
            </select>
            {fe.period && <span className={ui.fieldError}>{fe.period}</span>}
          </div>
          <div className={ui.field}>
            <label htmlFor="sv-date" className={ui.label}>
              {f.date}
            </label>
            <input
              id="sv-date"
              name="date"
              type="date"
              className={ui.input}
              key={periodId}
              defaultValue={defaultDate(period)}
              aria-invalid={fe.date ? true : undefined}
              aria-describedby={fe.date ? "sv-date-hint sv-date-error" : "sv-date-hint"}
            />
            <span id="sv-date-hint" className={ui.hint}>
              {f.dateHint}
            </span>
            {fe.date && (
              <span id="sv-date-error" className={ui.fieldError}>
                {fe.date}
              </span>
            )}
          </div>
        </div>

        <div className={ui.field}>
          <label htmlFor="sv-amount" className={ui.label}>
            {f.amount}
          </label>
          <input
            id="sv-amount"
            name="amount"
            inputMode="numeric"
            autoComplete="off"
            className={ui.input}
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            aria-invalid={fe.amount ? true : undefined}
            aria-describedby="sv-amount-hint"
          />
          <span id="sv-amount-hint" className={fe.amount ? ui.fieldError : ui.hint} aria-live="polite">
            {fe.amount ?? (amount ? en.form.amountHint(formatRWF(amount)) : "")}
          </span>
        </div>

        <div className={ui.row}>
          <div className={ui.field}>
            <label htmlFor="sv-method" className={ui.label}>
              {f.method}
            </label>
            <select id="sv-method" name="method" className={ui.input} defaultValue="MOBILE_MONEY">
              {(["MOBILE_MONEY", "CASH", "BANK"] as const).map((x) => (
                <option key={x} value={x}>
                  {en.methods[x]}
                </option>
              ))}
            </select>
          </div>
          <div className={ui.field}>
            <label htmlFor="sv-ref" className={ui.label}>
              {f.reference} <span className={ui.optional}>{en.form.optional}</span>
            </label>
            <input id="sv-ref" name="reference" className={ui.input} maxLength={100} aria-describedby="sv-ref-hint" />
            <span id="sv-ref-hint" className={ui.hint}>
              {f.referenceHint}
            </span>
          </div>
        </div>

        <div className={ui.field}>
          <label htmlFor="sv-note" className={ui.label}>
            {f.note} <span className={ui.optional}>{en.form.optional}</span>
          </label>
          <input id="sv-note" name="note" className={ui.input} maxLength={300} />
        </div>
      </form>
    </Modal>
  );
}
