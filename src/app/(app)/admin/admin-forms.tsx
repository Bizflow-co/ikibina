"use client";
// Super admin forms: register a group, change a group's plan, edit a plan.
// Every action checks requireSuperAdmin on the server again.
import { useActionState, useEffect, useState, useTransition } from "react";
import { submitKeepingValues } from "@/components/form-utils";
import { GroupFields } from "@/components/GroupFields";
import { PlusIcon } from "@/components/icons";
import { Modal } from "@/components/Modal";
import { useToast } from "@/components/Toast";
import ui from "@/components/ui.module.css";
import { en } from "@/messages/en";
import { registerGroup, setGroupPlan, updatePlan, type PlanFormState } from "@/server/admin";
import type { GroupFormState } from "@/server/groups";
import styles from "./admin.module.css";

const t = en.superAdmin;
const g = en.groups;

type PlanOption = { id: string; name: string; maxMembers: number | null };

export function RegisterGroupButton({ plans }: { plans: PlanOption[] }) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <button
        type="button"
        className={`${ui.button} ${ui.primary}`}
        onClick={() => {
          setKey((k) => k + 1);
          setOpen(true);
        }}
      >
        <PlusIcon />
        {g.register}
      </button>
      {open && <RegisterGroupModal key={key} plans={plans} onClose={() => setOpen(false)} />}
    </>
  );
}

function RegisterGroupModal({ plans, onClose }: { plans: PlanOption[]; onClose: () => void }) {
  const [state, action, pending] = useActionState(registerGroup, {} as GroupFormState);
  const [copied, setCopied] = useState(false);

  if (state.created) {
    const { created } = state;
    return (
      <Modal
        open
        onClose={onClose}
        title={g.created(created.name)}
        footer={
          <button type="button" className={`${ui.button} ${ui.primary}`} onClick={onClose}>
            {en.form.close}
          </button>
        }
      >
        {created.invite ? (
          <div className={ui.form}>
            <p>{g.chairmanInvite}</p>
            <label htmlFor="ch-invite" className={ui.label}>
              {en.members.invite.title}
            </label>
            <input id="ch-invite" className={ui.input} readOnly value={created.invite.url} onFocus={(e) => e.currentTarget.select()} />
            <p className={ui.hint}>{en.members.invite.expires(created.invite.expiresOn)}</p>
            <button
              type="button"
              className={`${ui.button} ${ui.secondary}`}
              onClick={async () => {
                await navigator.clipboard.writeText(created.invite!.url);
                setCopied(true);
              }}
            >
              {copied ? en.form.copied : en.form.copy}
            </button>
          </div>
        ) : (
          <p>{g.chairmanHasLogin}</p>
        )}
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={g.registerTitle}
      footer={
        <>
          <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onClose}>
            {en.form.cancel}
          </button>
          <button type="submit" form="register-form" className={`${ui.button} ${ui.primary}`} disabled={pending}>
            {pending ? en.form.saving : g.register}
          </button>
        </>
      }
    >
      <form id="register-form" className={ui.form} onSubmit={submitKeepingValues(action)} noValidate>
        {state.error && (
          <p className={ui.alert} role="alert">
            {state.error}
          </p>
        )}
        <GroupFields errors={state.fieldErrors} plans={plans} withChairman />
      </form>
    </Modal>
  );
}

export function GroupPlanSelect({
  organisationId,
  groupName,
  currentPlanId,
  plans,
}: {
  organisationId: string;
  groupName: string;
  currentPlanId: string;
  plans: PlanOption[];
}) {
  const [value, setValue] = useState(currentPlanId);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const toast = useToast();
  const id = `plan-${organisationId}`;

  return (
    <div className={ui.field}>
      <label htmlFor={id} className="visually-hidden">
        {t.table.changePlan(groupName)}
      </label>
      <select
        id={id}
        className={`${ui.input} ${styles.planSelect}`}
        value={value}
        disabled={busy}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => {
          const next = e.target.value;
          const previous = value;
          setValue(next);
          setError(null);
          startTransition(async () => {
            const result = await setGroupPlan(organisationId, next);
            if (result.ok) toast(t.table.planSaved);
            else {
              setValue(previous);
              setError(result.error ?? g.errors.unknown);
            }
          });
        }}
      >
        {!currentPlanId && <option value="">{t.table.noPlan}</option>}
        {plans.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      {error && (
        <span id={`${id}-error`} className={ui.fieldError}>
          {error}
        </span>
      )}
    </div>
  );
}

export function EditPlanButton({
  plan,
}: {
  plan: { id: string; name: string; pricePerMonth: number; maxMembers: number | null; active: boolean };
}) {
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(0);
  return (
    <>
      <button
        type="button"
        className={`${ui.button} ${ui.secondary}`}
        onClick={() => {
          setKey((k) => k + 1);
          setOpen(true);
        }}
      >
        {t.plans.edit}
        <span className="visually-hidden"> {plan.name}</span>
      </button>
      {open && <EditPlanModal key={key} plan={plan} onClose={() => setOpen(false)} />}
    </>
  );
}

function EditPlanModal({
  plan,
  onClose,
}: {
  plan: { id: string; name: string; pricePerMonth: number; maxMembers: number | null; active: boolean };
  onClose: () => void;
}) {
  const [state, action, pending] = useActionState(updatePlan.bind(null, plan.id), {} as PlanFormState);
  const toast = useToast();
  const fe = state.fieldErrors ?? {};

  useEffect(() => {
    if (state.ok) {
      toast(t.plans.saved);
      onClose();
    }
  }, [state.ok, toast, onClose]);

  return (
    <Modal
      open
      onClose={onClose}
      title={t.plans.editTitle(plan.name)}
      footer={
        <>
          <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onClose}>
            {en.form.cancel}
          </button>
          <button type="submit" form="plan-form" className={`${ui.button} ${ui.primary}`} disabled={pending}>
            {pending ? en.form.saving : en.form.save}
          </button>
        </>
      }
    >
      <form id="plan-form" className={ui.form} onSubmit={submitKeepingValues(action)} noValidate>
        {state.error && (
          <p className={ui.alert} role="alert">
            {state.error}
          </p>
        )}
        <div className={ui.field}>
          <label htmlFor="p-name" className={ui.label}>
            {t.plans.name}
          </label>
          <input id="p-name" name="name" className={ui.input} defaultValue={plan.name} aria-invalid={fe.name ? true : undefined} />
          {fe.name && <span className={ui.fieldError}>{fe.name}</span>}
        </div>
        <div className={ui.row}>
          <div className={ui.field}>
            <label htmlFor="p-price" className={ui.label}>
              {t.plans.price}
            </label>
            <input
              id="p-price"
              name="price"
              inputMode="numeric"
              className={ui.input}
              defaultValue={String(plan.pricePerMonth)}
              aria-invalid={fe.price ? true : undefined}
            />
            {fe.price && <span className={ui.fieldError}>{fe.price}</span>}
          </div>
          <div className={ui.field}>
            <label htmlFor="p-max" className={ui.label}>
              {t.plans.maxMembers}
            </label>
            <input
              id="p-max"
              name="maxMembers"
              inputMode="numeric"
              className={ui.input}
              defaultValue={plan.maxMembers === null ? "" : String(plan.maxMembers)}
              aria-describedby="p-max-hint"
              aria-invalid={fe.maxMembers ? true : undefined}
            />
            <span id="p-max-hint" className={fe.maxMembers ? ui.fieldError : ui.hint}>
              {fe.maxMembers ?? t.plans.maxMembersHint}
            </span>
          </div>
        </div>
        <label className={ui.label} style={{ display: "flex", gap: 8, alignItems: "center", minHeight: 44 }}>
          <input type="checkbox" name="active" defaultChecked={plan.active} style={{ width: 20, height: 20 }} />
          {t.plans.active}
        </label>
      </form>
    </Modal>
  );
}
