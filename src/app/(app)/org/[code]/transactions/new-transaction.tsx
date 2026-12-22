"use client";
// "New transaction": a saving for a member, or a bank charge for the group.
// Two steps: fill in, then check a short summary before saving (docs/DESIGN.md §7).
import { startTransition, useActionState, useEffect, useState } from "react";
import { PlusIcon } from "@/components/icons";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import ui from "@/components/ui.module.css";
import type { PeriodStatus, Role } from "@/generated/prisma/enums";
import { formatRWF, parseAmount, periodLabel, toDateInput } from "@/lib/format";
import { en } from "@/messages/en";
import { createTransaction, type RecordState } from "@/server/transactions";

const t = en.transactions;
const f = t.form;

interface Options {
  role: Role;
  periods: { id: string; year: number; month: number; status: PeriodStatus }[];
  members: { id: string; name: string; active: boolean }[];
}

export function NewTransactionButton({ code, options }: { code: string; options: Options }) {
  const [open, setOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  return (
    <>
      <button
        type="button"
        className={`${ui.button} ${ui.primary}`}
        onClick={() => {
          setFormKey((k) => k + 1);
          setOpen(true);
        }}
      >
        <PlusIcon />
        {t.new}
      </button>
      {open && <NewTransactionModal key={formKey} code={code} options={options} onClose={() => setOpen(false)} />}
    </>
  );
}

function defaultDate(period: { year: number; month: number } | undefined): string {
  const today = new Date();
  if (!period) return toDateInput(today);
  const inPeriod = today.getUTCFullYear() === period.year && today.getUTCMonth() + 1 === period.month;
  return inPeriod ? toDateInput(today) : `${period.year}-${String(period.month).padStart(2, "0")}-01`;
}

function NewTransactionModal({ code, options, onClose }: { code: string; options: Options; onClose: () => void }) {
  const [state, dispatch, pending] = useActionState(createTransaction.bind(null, code), {} as RecordState);
  const toast = useToast();
  // One key per open form: if the form is sent twice, the server saves it once.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [step, setStep] = useState<"form" | "check">("form");
  const [summary, setSummary] = useState<{ data: FormData; text: string } | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const openPeriods = options.periods.filter((p) => p.status === "OPEN");
  const members = options.members.filter((m) => m.active);
  const [type, setType] = useState<"DEPOSIT" | "BANK_CHARGE">("DEPOSIT");
  const [periodId, setPeriodId] = useState(openPeriods[0]?.id ?? "");
  const [amountText, setAmountText] = useState("");
  const amount = parseAmount(amountText);
  const period = openPeriods.find((p) => p.id === periodId);

  const [lastState, setLastState] = useState(state);
  if (state !== lastState) {
    setLastState(state);
    // The server found a problem: go back to the form, which still holds the values.
    if (!state.ok) setStep("form");
  }

  useEffect(() => {
    if (state.ok) {
      toast(t.toast.saved);
      onClose();
    }
  }, [state.ok, toast, onClose]);

  const fe = state.fieldErrors ?? {};
  const willConfirm = options.role === "TREASURER";

  const check = (form: HTMLFormElement) => {
    const data = new FormData(form);
    if (!amount || amount <= 0) return setLocalError(en.form.amountInvalid);
    if (type === "DEPOSIT" && !data.get("member")) return setLocalError(t.errors.member);
    if (!period) return setLocalError(t.errors.period);
    setLocalError(null);
    const member = members.find((m) => m.id === data.get("member"));
    setSummary({
      data,
      text: f.confirmText(en.types[type], formatRWF(amount), type === "DEPOSIT" ? (member?.name ?? "") : "", periodLabel(period)),
    });
    setStep("check");
  };

  if (openPeriods.length === 0) {
    return (
      <Modal open onClose={onClose} title={f.title}>
        <p className={ui.notice}>{f.noOpenPeriod}</p>
      </Modal>
    );
  }

  const footer =
    step === "form" ? (
      <>
        <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onClose}>
          {en.form.cancel}
        </button>
        <button type="submit" form="tx-form" className={`${ui.button} ${ui.primary}`}>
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
          className={`${ui.button} ${ui.primary}`}
          disabled={pending}
          onClick={() => summary && startTransition(() => dispatch(summary.data))}
        >
          {pending ? en.form.saving : f.confirmSave}
        </button>
      </>
    );

  return (
    <Modal open onClose={onClose} title={step === "form" ? f.title : f.confirmTitle} footer={footer}>
      {step === "check" && summary && (
        <div className={ui.form}>
          {state.error && (
            <p className={ui.alert} role="alert">
              {state.error}
            </p>
          )}
          <p>{summary.text}</p>
          <p className={ui.notice}>{willConfirm ? f.willBeConfirmed : f.willBePending}</p>
        </div>
      )}

      {/* Stays mounted while checking, so nothing typed is lost when going back. */}
      <form
        id="tx-form"
        className={ui.form}
        hidden={step !== "form"}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          check(e.currentTarget);
        }}
      >
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
        {(localError || state.error) && (
          <p className={ui.alert} role="alert">
            {localError ?? state.error}
          </p>
        )}

        <fieldset className={ui.field} style={{ border: "none" }}>
          <legend className={ui.label}>{f.type}</legend>
          <div className={ui.actions}>
            {(["DEPOSIT", "BANK_CHARGE"] as const).map((ty) => (
              <label key={ty} className={`${ui.button} ${type === ty ? ui.primary : ui.secondary}`}>
                <input
                  type="radio"
                  name="type"
                  value={ty}
                  checked={type === ty}
                  onChange={() => setType(ty)}
                  className="visually-hidden"
                />
                {en.types[ty]}
              </label>
            ))}
          </div>
        </fieldset>

        {type === "DEPOSIT" && (
          <div className={ui.field}>
            <label htmlFor="tx-member" className={ui.label}>
              {f.member}
            </label>
            <select
              id="tx-member"
              name="member"
              className={ui.input}
              defaultValue=""
              aria-invalid={fe.member ? true : undefined}
              aria-describedby={fe.member ? "tx-member-error" : undefined}
            >
              <option value="" disabled>
                {f.chooseMember}
              </option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            {fe.member && (
              <span id="tx-member-error" className={ui.fieldError}>
                {fe.member}
              </span>
            )}
          </div>
        )}

        <div className={ui.row}>
          <div className={ui.field}>
            <label htmlFor="tx-period" className={ui.label}>
              {f.period}
            </label>
            <select
              id="tx-period"
              name="period"
              className={ui.input}
              value={periodId}
              onChange={(e) => setPeriodId(e.target.value)}
              aria-invalid={fe.period ? true : undefined}
            >
              {openPeriods.map((p) => (
                <option key={p.id} value={p.id}>
                  {periodLabel(p)}
                </option>
              ))}
            </select>
            {fe.period && <span className={ui.fieldError}>{fe.period}</span>}
          </div>
          <div className={ui.field}>
            <label htmlFor="tx-date" className={ui.label}>
              {f.date}
            </label>
            <input
              id="tx-date"
              name="date"
              type="date"
              className={ui.input}
              key={periodId}
              defaultValue={defaultDate(period)}
              aria-invalid={fe.date ? true : undefined}
              aria-describedby={fe.date ? "tx-date-hint tx-date-error" : "tx-date-hint"}
            />
            <span id="tx-date-hint" className={ui.hint}>
              {f.dateHint}
            </span>
            {fe.date && (
              <span id="tx-date-error" className={ui.fieldError}>
                {fe.date}
              </span>
            )}
          </div>
        </div>

        <div className={ui.field}>
          <label htmlFor="tx-amount" className={ui.label}>
            {f.amount}
          </label>
          <input
            id="tx-amount"
            name="amount"
            inputMode="numeric"
            autoComplete="off"
            className={ui.input}
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            aria-invalid={fe.amount ? true : undefined}
            aria-describedby="tx-amount-hint"
          />
          <span id="tx-amount-hint" className={fe.amount ? ui.fieldError : ui.hint} aria-live="polite">
            {fe.amount ?? (amount ? en.form.amountHint(formatRWF(amount)) : "")}
          </span>
        </div>

        <div className={ui.row}>
          <div className={ui.field}>
            <label htmlFor="tx-method" className={ui.label}>
              {f.method}
            </label>
            <select id="tx-method" name="method" className={ui.input} defaultValue="MOBILE_MONEY">
              {(["MOBILE_MONEY", "CASH", "BANK"] as const).map((m) => (
                <option key={m} value={m}>
                  {en.methods[m]}
                </option>
              ))}
            </select>
          </div>
          <div className={ui.field}>
            <label htmlFor="tx-ref" className={ui.label}>
              {f.reference} <span className={ui.optional}>{en.form.optional}</span>
            </label>
            <input id="tx-ref" name="reference" className={ui.input} maxLength={100} aria-describedby="tx-ref-hint" />
            <span id="tx-ref-hint" className={ui.hint}>
              {f.referenceHint}
            </span>
          </div>
        </div>

        <div className={ui.field}>
          <label htmlFor="tx-note" className={ui.label}>
            {f.note} <span className={ui.optional}>{en.form.optional}</span>
          </label>
          <input id="tx-note" name="note" className={ui.input} maxLength={300} />
        </div>
      </form>
    </Modal>
  );
}
