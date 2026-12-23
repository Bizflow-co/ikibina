"use client";
// Buttons and forms of the loans pages. The server checks every rule again.
import { startTransition, useActionState, useEffect, useState } from "react";
import { PlusIcon } from "@/components/icons";
import { Modal } from "@/components/Modal";
import { MoneyFormModal, ReasonModal, type Period } from "@/components/MoneyForm";
import { useToast } from "@/components/Toast";
import ui from "@/components/ui.module.css";
import type { Role } from "@/generated/prisma/enums";
import { formatRWF, parseAmount, periodLabel } from "@/lib/format";
import { en } from "@/messages/en";
import { boardDecides, cashCovers } from "@/server/loan-policy";
import {
  approveLoan,
  cancelLoan,
  chargeAmande,
  payAmande,
  payOutLoan,
  recordRepayment,
  rejectLoan,
  requestLoan,
  waiveAmande,
  type LoanFormState,
} from "@/server/loans";
import styles from "./loans.module.css";

const t = en.loans;

type Member = { id: string; name: string };

function MemberSelect({ members, id = "lf-member" }: { members: Member[]; id?: string }) {
  return (
    <div className={ui.field}>
      <label htmlFor={id} className={ui.label}>
        {t.request.member}
      </label>
      <select id={id} name="member" className={ui.input} defaultValue="">
        <option value="" disabled>
          {t.request.chooseMember}
        </option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
    </div>
  );
}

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

// ─── Request ────────────────────────────────────────────────────────────

/** A member asks for themselves; an admin may pass `members` to ask for someone. */
export function RequestLoanButton({ code, members, primary = true }: { code: string; members?: Member[]; primary?: boolean }) {
  const m = useOpen();
  return (
    <>
      <button type="button" className={`${ui.button} ${primary ? ui.primary : ui.secondary}`} onClick={m.show}>
        <PlusIcon />
        {members ? t.request.newButton : t.request.button}
      </button>
      {m.open && <RequestModal key={m.key} code={code} members={members} onClose={m.hide} />}
    </>
  );
}

function RequestModal({ code, members, onClose }: { code: string; members?: Member[]; onClose: () => void }) {
  const [state, dispatch, pending] = useActionState(requestLoan.bind(null, code), {} as LoanFormState);
  const [amountText, setAmountText] = useState("");
  const amount = parseAmount(amountText);
  const toast = useToast();
  useEffect(() => {
    if (state.ok) {
      toast(t.request.saved);
      onClose();
    }
  }, [state.ok, toast, onClose]);
  const fe = state.fieldErrors ?? {};
  return (
    <Modal
      open
      onClose={onClose}
      title={t.request.title}
      footer={
        <>
          <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onClose}>
            {en.form.cancel}
          </button>
          <button type="submit" form="loan-request" className={`${ui.button} ${ui.primary}`} disabled={pending}>
            {pending ? en.form.saving : t.request.save}
          </button>
        </>
      }
    >
      <form
        id="loan-request"
        className={ui.form}
        noValidate
        onSubmit={(ev) => {
          ev.preventDefault();
          const fd = new FormData(ev.currentTarget);
          startTransition(() => dispatch(fd));
        }}
      >
        {(state.error || fe.member) && (
          <p className={ui.alert} role="alert">
            {state.error || fe.member}
          </p>
        )}
        <p className={ui.notice}>{t.request.note}</p>
        {members && <MemberSelect members={members} />}
        <div className={ui.field}>
          <label htmlFor="lr-amount" className={ui.label}>
            {t.request.amount}
          </label>
          <input
            id="lr-amount"
            name="amount"
            inputMode="numeric"
            autoComplete="off"
            className={ui.input}
            value={amountText}
            onChange={(ev) => setAmountText(ev.target.value)}
            aria-invalid={fe.amount ? true : undefined}
            aria-describedby="lr-amount-hint"
          />
          <span id="lr-amount-hint" className={fe.amount ? ui.fieldError : ui.hint} aria-live="polite">
            {fe.amount ?? (amount ? en.form.amountHint(formatRWF(amount)) : "")}
          </span>
        </div>
        <div className={ui.field}>
          <label htmlFor="lr-purpose" className={ui.label}>
            {t.request.purpose} <span className={ui.optional}>{en.form.optional}</span>
          </label>
          <input id="lr-purpose" name="purpose" className={ui.input} maxLength={300} aria-describedby="lr-purpose-hint" />
          <span id="lr-purpose-hint" className={ui.hint}>
            {t.request.purposeHint}
          </span>
        </div>
      </form>
    </Modal>
  );
}

// ─── Approve, reject, cancel ────────────────────────────────────────────

export interface RequestView {
  id: string;
  amount: number;
  memberName: string;
  borrowerRole: Role;
}

export function ApproveButton({
  code,
  request,
  facts,
}: {
  code: string;
  request: RequestView;
  facts: { shares: number; balance: number; cash: number };
}) {
  const m = useOpen();
  const toast = useToast();
  const board = boardDecides(request.borrowerRole);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const a = t.approve;
  const run = async () => {
    setPending(true);
    const result = await approveLoan(code, request.id, note);
    setPending(false);
    if (result.ok) {
      toast(a.saved);
      m.hide();
    } else setError(result.error ?? t.errors.unknown);
  };
  return (
    <>
      <button type="button" className={`${ui.button} ${ui.green}`} onClick={() => (setError(null), setNote(""), m.show())}>
        {t.requests.approve}
      </button>
      {m.open && (
        <Modal
          open
          onClose={m.hide}
          title={a.title(request.memberName)}
          footer={
            <>
              <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={m.hide} disabled={pending}>
                {en.form.cancel}
              </button>
              <button type="button" className={`${ui.button} ${ui.green}`} onClick={run} disabled={pending}>
                {pending ? en.form.saving : a.confirm}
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
            <h3 className={ui.label}>{a.facts}</h3>
            <dl className={styles.facts}>
              <dt>{a.amount}</dt>
              <dd className="tabular">{formatRWF(request.amount)}</dd>
              <dt>{a.shares}</dt>
              <dd className="tabular">{formatRWF(facts.shares)}</dd>
              <dt>{a.balance}</dt>
              <dd className="tabular">{formatRWF(facts.balance)}</dd>
              <dt>{a.cash}</dt>
              <dd className="tabular">{formatRWF(facts.cash)}</dd>
            </dl>
            <p className={ui.hint}>{a.noLimit}</p>
            {!cashCovers(facts.cash, request.amount) && <p className={ui.notice}>{a.overCash}</p>}
            {board && (
              <div className={ui.field}>
                <p className={ui.notice}>{a.boardHint}</p>
                <label htmlFor="board-note" className={ui.label}>
                  {a.boardNote}
                </label>
                <textarea
                  id="board-note"
                  className={ui.input}
                  rows={3}
                  maxLength={300}
                  value={note}
                  onChange={(ev) => setNote(ev.target.value)}
                />
              </div>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

export function RejectButton({ code, id }: { code: string; id: string }) {
  const m = useOpen();
  const toast = useToast();
  return (
    <>
      <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={m.show}>
        {t.requests.reject}
      </button>
      {m.open && (
        <ReasonModal
          title={t.reject.title}
          label={t.reject.reason}
          confirmLabel={t.reject.confirm}
          action={(reason) => rejectLoan(code, id, reason)}
          onDone={() => (toast(t.reject.saved), m.hide())}
          onClose={m.hide}
        />
      )}
    </>
  );
}

export function CancelButton({ code, id }: { code: string; id: string }) {
  const m = useOpen();
  const toast = useToast();
  return (
    <>
      <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={m.show}>
        {t.requests.cancel}
      </button>
      {m.open && (
        <ReasonModal
          title={t.cancel.title}
          label={t.cancel.reason}
          confirmLabel={t.cancel.confirm}
          action={(reason) => cancelLoan(code, id, reason)}
          onDone={() => (toast(t.cancel.saved), m.hide())}
          onClose={m.hide}
        />
      )}
    </>
  );
}

// ─── Money records ──────────────────────────────────────────────────────

export function PayOutButton({ code, request, periods }: { code: string; request: RequestView; periods: Period[] }) {
  const m = useOpen();
  return (
    <>
      <button type="button" className={`${ui.button} ${ui.primary}`} onClick={m.show}>
        {t.requests.payOut}
      </button>
      {m.open && (
        <MoneyFormModal
          key={m.key}
          title={t.payout.title(request.memberName)}
          action={payOutLoan.bind(null, code, request.id)}
          periods={periods}
          onClose={m.hide}
          savedText={t.payout.saved}
          fixedAmount={request.amount}
          intro={<p>{t.payout.intro(formatRWF(request.amount))}</p>}
          summary={(amount, period) => en.transactions.form.confirmText(en.types.LOAN, amount, request.memberName, period)}
        />
      )}
    </>
  );
}

export function RepaymentButton({ code, members, periods }: { code: string; members: Member[]; periods: Period[] }) {
  const m = useOpen();
  return (
    <>
      <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={m.show}>
        <PlusIcon />
        {t.repayment.button}
      </button>
      {m.open && (
        <MoneyFormModal
          key={m.key}
          title={t.repayment.title}
          action={recordRepayment.bind(null, code)}
          periods={periods}
          onClose={m.hide}
          savedText={t.repayment.saved}
          intro={<p className={ui.hint}>{t.repayment.hint}</p>}
          summary={(amount, period) => en.transactions.form.confirmText(en.types.REPAYMENT, amount, "", period)}
        >
          <MemberSelect members={members} id="rp-member" />
        </MoneyFormModal>
      )}
    </>
  );
}

export function ChargeAmandeButton({
  code,
  members,
  periods,
  lateAmount,
}: {
  code: string;
  members: Member[];
  periods: Period[];
  lateAmount: number;
}) {
  const m = useOpen();
  return (
    <>
      <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={m.show}>
        <PlusIcon />
        {t.amande.charge}
      </button>
      {m.open && <ChargeAmandeModal key={m.key} code={code} members={members} periods={periods} lateAmount={lateAmount} onClose={m.hide} />}
    </>
  );
}

function ChargeAmandeModal({
  code,
  members,
  periods,
  lateAmount,
  onClose,
}: {
  code: string;
  members: Member[];
  periods: Period[];
  lateAmount: number;
  onClose: () => void;
}) {
  const toast = useToast();
  const am = t.amande;
  const [state, dispatch, pending] = useActionState(chargeAmande.bind(null, code), {} as LoanFormState);
  const [kind, setKind] = useState<"LATE_SAVINGS" | "OTHER">("LATE_SAVINGS");
  useEffect(() => {
    if (state.ok) {
      toast(am.chargedSaved);
      onClose();
    }
  }, [state.ok, toast, onClose, am.chargedSaved]);
  const fe = state.fieldErrors ?? {};
  const error = state.error || Object.values(fe).find(Boolean);
  return (
    <Modal
      open
      onClose={onClose}
      title={am.chargeTitle}
      footer={
        <>
          <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onClose}>
            {en.form.cancel}
          </button>
          <button type="submit" form="charge-amande" className={`${ui.button} ${ui.primary}`} disabled={pending}>
            {pending ? en.form.saving : am.charge}
          </button>
        </>
      }
    >
      <form
        id="charge-amande"
        className={ui.form}
        noValidate
        onSubmit={(ev) => {
          ev.preventDefault();
          const fd = new FormData(ev.currentTarget);
          startTransition(() => dispatch(fd));
        }}
      >
        {error && (
          <p className={ui.alert} role="alert">
            {error}
          </p>
        )}
        <MemberSelect members={members} id="ca-member" />
        <fieldset className={ui.field} style={{ border: "none" }}>
          <legend className={ui.label}>{am.kind}</legend>
          <div className={ui.actions}>
            {(["LATE_SAVINGS", "OTHER"] as const).map((k) => (
              <label key={k} className={`${ui.button} ${kind === k ? ui.primary : ui.secondary}`}>
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="visually-hidden" />
                {am.kinds[k]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className={ui.field}>
          <label htmlFor="ca-period" className={ui.label}>
            {en.transactions.form.period}
          </label>
          <select id="ca-period" name="period" className={ui.input} defaultValue={periods[0]?.id}>
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {periodLabel(p)}
              </option>
            ))}
          </select>
        </div>
        {kind === "LATE_SAVINGS" ? (
          <p className={ui.notice}>{am.lateAmount(formatRWF(lateAmount))}</p>
        ) : (
          <div className={ui.field}>
            <label htmlFor="ca-amount" className={ui.label}>
              {am.amount}
            </label>
            <input id="ca-amount" name="amount" inputMode="numeric" autoComplete="off" className={ui.input} />
          </div>
        )}
        <div className={ui.field}>
          <label htmlFor="ca-reason" className={ui.label}>
            {am.reason} {kind === "LATE_SAVINGS" && <span className={ui.optional}>{en.form.optional}</span>}
          </label>
          <input id="ca-reason" name="reason" className={ui.input} maxLength={300} aria-describedby="ca-reason-hint" />
          <span id="ca-reason-hint" className={ui.hint}>
            {am.reasonHint}
          </span>
        </div>
      </form>
    </Modal>
  );
}

export function PayAmandeButton({
  code,
  penalty,
  periods,
}: {
  code: string;
  penalty: { id: string; memberName: string; payable: number };
  periods: Period[];
}) {
  const m = useOpen();
  const am = t.amande;
  return (
    <>
      <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={m.show}>
        {am.pay}
      </button>
      {m.open && (
        <MoneyFormModal
          key={m.key}
          title={am.payTitle(penalty.memberName)}
          action={payAmande.bind(null, code, penalty.id)}
          periods={periods}
          onClose={m.hide}
          savedText={am.paidSaved}
          maxHint={am.payHint(formatRWF(penalty.payable))}
          summary={(amount, period) => en.transactions.form.confirmText(en.types.AMANDE, amount, penalty.memberName, period)}
        />
      )}
    </>
  );
}

export function WaiveButton({ code, id }: { code: string; id: string }) {
  const m = useOpen();
  const toast = useToast();
  const am = t.amande;
  return (
    <>
      <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={m.show}>
        {am.waive}
      </button>
      {m.open && (
        <ReasonModal
          title={am.waiveTitle}
          label={am.reason}
          hint={am.waiveHint}
          confirmLabel={am.waive}
          action={(reason) => waiveAmande(code, id, reason)}
          onDone={() => (toast(am.waivedSaved), m.hide())}
          onClose={m.hide}
        />
      )}
    </>
  );
}
