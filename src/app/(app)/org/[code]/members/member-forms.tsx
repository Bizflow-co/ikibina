"use client";
// Forms on the members page: add, edit, invite link, mark as left.
// Each one calls a server action; the server checks the permission again.
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition } from "react";
import { PlusIcon } from "@/components/icons";
import { Modal } from "@/components/Modal";
import { submitKeepingValues } from "@/components/form-utils";
import { useToast } from "@/components/Toast";
import ui from "@/components/ui.module.css";
import { toDateInput } from "@/lib/format";
import { en } from "@/messages/en";
import { createInvite } from "@/server/invites";
import {
  addMember,
  deactivateMember,
  reactivateMember,
  updateMember,
  type MemberFormState,
} from "@/server/members";
import styles from "./members.module.css";

const t = en.members;

function FieldError({ id, text }: { id: string; text?: string }) {
  return text ? (
    <span id={id} className={ui.fieldError}>
      {text}
    </span>
  ) : null;
}

/** Name, phone and email fields, shared by "add" and "edit". */
function DetailFields({
  state,
  values,
}: {
  state: MemberFormState;
  values?: { name: string; phone: string | null; email: string | null };
}) {
  const fe = state.fieldErrors ?? {};
  return (
    <>
      <div className={ui.field}>
        <label htmlFor="m-name" className={ui.label}>
          {t.fields.name}
        </label>
        <input
          id="m-name"
          name="name"
          className={ui.input}
          autoComplete="off"
          defaultValue={values?.name}
          required
          aria-invalid={fe.name ? true : undefined}
          aria-describedby={fe.name ? "m-name-error" : undefined}
        />
        <FieldError id="m-name-error" text={fe.name} />
      </div>
      <div className={ui.row}>
        <div className={ui.field}>
          <label htmlFor="m-phone" className={ui.label}>
            {t.fields.phone}
          </label>
          <div className={ui.prefixed}>
            <span className={ui.prefix}>+250</span>
            <input
              id="m-phone"
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              className={ui.input}
              defaultValue={values?.phone?.replace(/^\+250/, "") ?? ""}
              required
              aria-invalid={fe.phone ? true : undefined}
              aria-describedby={fe.phone ? "m-phone-hint m-phone-error" : "m-phone-hint"}
            />
          </div>
          <span id="m-phone-hint" className={ui.hint}>
            {t.fields.phoneHint}
          </span>
          <FieldError id="m-phone-error" text={fe.phone} />
        </div>
        <div className={ui.field}>
          <label htmlFor="m-email" className={ui.label}>
            {t.fields.email} <span className={ui.optional}>{en.form.optional}</span>
          </label>
          <input
            id="m-email"
            name="email"
            type="email"
            autoComplete="off"
            className={ui.input}
            defaultValue={values?.email ?? ""}
            aria-invalid={fe.email ? true : undefined}
            aria-describedby={fe.email ? "m-email-error" : undefined}
          />
          <FieldError id="m-email-error" text={fe.email} />
        </div>
      </div>
    </>
  );
}

function SubmitButton({ pending, label }: { pending: boolean; label: string }) {
  return (
    <button type="submit" form="member-form" className={`${ui.button} ${ui.primary}`} disabled={pending}>
      {pending ? en.form.saving : label}
    </button>
  );
}

/** Shows a one-time invite link with a copy button. */
function InviteLink({ url, expiresOn }: { url: string; expiresOn: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className={ui.form}>
      <p>{t.invite.body}</p>
      <label htmlFor="invite-url" className={ui.label}>
        {t.invite.title}
      </label>
      <input id="invite-url" className={ui.input} readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
      <p className={ui.hint}>{t.invite.expires(expiresOn)}</p>
      <button
        type="button"
        className={`${ui.button} ${ui.secondary}`}
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          setCopied(true);
        }}
      >
        {copied ? en.form.copied : en.form.copy}
      </button>
    </div>
  );
}

export function AddMemberButton({ code }: { code: string }) {
  const [open, setOpen] = useState(false);
  // A new key each time the modal opens gives a fresh, empty form.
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
        {t.add}
      </button>
      {open && <AddMemberModal key={formKey} code={code} onClose={() => setOpen(false)} />}
    </>
  );
}

function AddMemberModal({ code, onClose }: { code: string; onClose: () => void }) {
  const [state, action, pending] = useActionState(addMember.bind(null, code), {} as MemberFormState);
  const router = useRouter();
  const toast = useToast();

  useEffect(() => {
    if (state.added) {
      toast(t.addSaved(state.added.name));
      router.replace(`/org/${code}/members?m=${state.added.membershipId}`);
    }
  }, [state.added, code, router, toast]);

  if (state.added) {
    return (
      <Modal open onClose={onClose} title={t.addSaved(state.added.name)} footer={
        <button type="button" className={`${ui.button} ${ui.primary}`} onClick={onClose}>
          {en.form.close}
        </button>
      }>
        {state.added.invite ? (
          <InviteLink url={state.added.invite.url} expiresOn={state.added.invite.expiresOn} />
        ) : (
          <p>{t.invite.alreadyHasLogin}</p>
        )}
      </Modal>
    );
  }

  const fe = state.fieldErrors ?? {};
  return (
    <Modal
      open
      onClose={onClose}
      title={t.addTitle}
      footer={
        <>
          <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onClose}>
            {en.form.cancel}
          </button>
          <SubmitButton pending={pending} label={t.add} />
        </>
      }
    >
      <form id="member-form" onSubmit={submitKeepingValues(action)} className={ui.form} noValidate>
        {state.error && (
          <p className={ui.alert} role="alert">
            {state.error}
          </p>
        )}
        <DetailFields state={state} />
        <div className={ui.row}>
          <div className={ui.field}>
            <label htmlFor="m-joined" className={ui.label}>
              {t.fields.joinedOn}
            </label>
            <input
              id="m-joined"
              name="joinedOn"
              type="date"
              className={ui.input}
              defaultValue={toDateInput(new Date())}
              required
            />
            <FieldError id="m-joined-error" text={fe.joinedOn} />
          </div>
          <div className={ui.field}>
            <label htmlFor="m-opening" className={ui.label}>
              {t.fields.openingShares}
            </label>
            <input
              id="m-opening"
              name="openingShares"
              inputMode="numeric"
              className={ui.input}
              defaultValue="0"
              aria-invalid={fe.openingShares ? true : undefined}
              aria-describedby={fe.openingShares ? "m-opening-hint m-opening-error" : "m-opening-hint"}
            />
            <span id="m-opening-hint" className={ui.hint}>
              {t.fields.openingSharesHint}
            </span>
            <FieldError id="m-opening-error" text={fe.openingShares} />
          </div>
        </div>
      </form>
    </Modal>
  );
}

interface MemberSummary {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  status: "ACTIVE" | "INACTIVE";
  hasLogin: boolean;
  inOtherGroups: boolean;
}

export function MemberActions({ code, member, isMe }: { code: string; member: MemberSummary; isMe: boolean }) {
  const [modal, setModal] = useState<"edit" | "leave" | "invite" | null>(null);
  const [invite, setInvite] = useState<{ url: string; expiresOn: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const toast = useToast();

  const makeInvite = () =>
    startTransition(async () => {
      setError(null);
      const result = await createInvite(code, member.id);
      if (result.ok) {
        setInvite({ url: result.url, expiresOn: new Date(result.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) });
        setModal("invite");
      } else {
        setError(result.reason === "already-has-login" ? t.invite.alreadyHasLogin : t.errors.unknown);
      }
    });

  const leave = () =>
    startTransition(async () => {
      const result = await deactivateMember(code, member.id);
      if (result.ok) {
        toast(t.toast.deactivated);
        setModal(null);
      } else {
        setError(result.error ?? t.errors.unknown);
        setModal(null);
      }
    });

  const comeBack = () =>
    startTransition(async () => {
      const result = await reactivateMember(code, member.id);
      if (result.ok) toast(t.toast.reactivated);
      else setError(result.error ?? t.errors.unknown);
    });

  return (
    <div className={styles.actionsBlock}>
      {error && (
        <p className={ui.alert} role="alert">
          {error}
        </p>
      )}
      <div className={ui.actions}>
        <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={() => setModal("edit")}>
          {t.edit}
        </button>
        {member.status === "ACTIVE" && !member.hasLogin && (
          <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={makeInvite} disabled={busy}>
            {t.invite.make}
          </button>
        )}
        {member.status === "ACTIVE" && !isMe && (
          <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={() => setModal("leave")}>
            {t.deactivate}
          </button>
        )}
        {member.status === "INACTIVE" && (
          <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={comeBack} disabled={busy}>
            {t.reactivate}
          </button>
        )}
      </div>

      {modal === "edit" && <EditMemberModal code={code} member={member} onClose={() => setModal(null)} />}

      {modal === "invite" && invite && (
        <Modal open onClose={() => setModal(null)} title={t.invite.title} footer={
          <button type="button" className={`${ui.button} ${ui.primary}`} onClick={() => setModal(null)}>
            {en.form.close}
          </button>
        }>
          <InviteLink url={invite.url} expiresOn={invite.expiresOn} />
        </Modal>
      )}

      {modal === "leave" && (
        <Modal
          open
          onClose={() => setModal(null)}
          title={t.deactivateTitle}
          footer={
            <>
              <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={() => setModal(null)}>
                {en.form.cancel}
              </button>
              <button type="button" className={`${ui.button} ${ui.danger}`} onClick={leave} disabled={busy}>
                {busy ? en.form.saving : t.deactivateConfirm}
              </button>
            </>
          }
        >
          <p>{t.deactivateBody(member.name)}</p>
        </Modal>
      )}
    </div>
  );
}

function EditMemberModal({ code, member, onClose }: { code: string; member: MemberSummary; onClose: () => void }) {
  const [state, action, pending] = useActionState(updateMember.bind(null, code, member.id), {} as MemberFormState);
  const toast = useToast();

  useEffect(() => {
    if (state.ok) {
      toast(t.toast.saved);
      onClose();
    }
  }, [state.ok, toast, onClose]);

  return (
    <Modal
      open
      onClose={onClose}
      title={t.editTitle}
      footer={
        <>
          <button type="button" className={`${ui.button} ${ui.secondary}`} onClick={onClose}>
            {en.form.cancel}
          </button>
          {!member.inOtherGroups && <SubmitButton pending={pending} label={en.form.save} />}
        </>
      }
    >
      {member.inOtherGroups ? (
        <p className={ui.notice}>{t.editShared}</p>
      ) : (
        <form id="member-form" onSubmit={submitKeepingValues(action)} className={ui.form} noValidate>
          {state.error && (
            <p className={ui.alert} role="alert">
              {state.error}
            </p>
          )}
          <DetailFields state={state} values={member} />
        </form>
      )}
    </Modal>
  );
}
