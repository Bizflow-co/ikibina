"use client";
import { useActionState } from "react";
import { en } from "@/messages/en";
import { acceptInvite, type AcceptInviteState } from "@/server/invites";
import styles from "../../auth.module.css";

const t = en.invite;

export function InviteForm({ token, minLength }: { token: string; minLength: number }) {
  const [state, formAction, pending] = useActionState<AcceptInviteState, FormData>(acceptInvite, {});
  const passwordError = state.fieldErrors?.password;
  const confirmError = state.fieldErrors?.confirm;

  return (
    <form action={formAction} className={styles.form} noValidate>
      <input type="hidden" name="token" value={token} />
      {state.error && (
        <p className={styles.alert} role="alert">
          {state.error}
        </p>
      )}

      <div className={styles.field}>
        <label htmlFor="password" className={styles.label}>
          {t.passwordLabel}
        </label>
        <input
          id="password"
          name="password"
          type="password"
          className={styles.input}
          autoComplete="new-password"
          minLength={minLength}
          required
          aria-invalid={passwordError ? true : undefined}
          aria-describedby={passwordError ? "password-hint password-error" : "password-hint"}
        />
        <span id="password-hint" className={styles.hint}>
          {t.passwordHint(minLength)}
        </span>
        {passwordError && (
          <span id="password-error" className={styles.fieldError}>
            {passwordError}
          </span>
        )}
      </div>

      <div className={styles.field}>
        <label htmlFor="confirm" className={styles.label}>
          {t.confirmLabel}
        </label>
        <input
          id="confirm"
          name="confirm"
          type="password"
          className={styles.input}
          autoComplete="new-password"
          required
          aria-invalid={confirmError ? true : undefined}
          aria-describedby={confirmError ? "confirm-error" : undefined}
        />
        {confirmError && (
          <span id="confirm-error" className={styles.fieldError}>
            {confirmError}
          </span>
        )}
      </div>

      <button type="submit" className={styles.submit} disabled={pending}>
        {pending ? t.submitting : t.submit}
      </button>
    </form>
  );
}
