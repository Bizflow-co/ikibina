"use client";
// The login form. It runs in the browser only for the show/hide button and the
// "Signing in…" state; the check itself happens in the signIn server action.
import { useActionState, useState } from "react";
import { en } from "@/messages/en";
import { signIn, type LoginState } from "@/server/login";
import styles from "../auth.module.css";

const t = en.login;

export function LoginForm() {
  // useActionState keeps the action's last answer (an error, the typed value)
  // and tells us while it is running.
  const [state, formAction, pending] = useActionState<LoginState, FormData>(signIn, {});
  const [showPassword, setShowPassword] = useState(false);

  return (
    <form action={formAction} className={styles.form} noValidate>
      {state.error && (
        <p className={styles.alert} role="alert" id="login-error">
          {state.error}
        </p>
      )}

      <div className={styles.field}>
        <label htmlFor="identifier" className={styles.label}>
          {t.identifierLabel}
        </label>
        <input
          id="identifier"
          name="identifier"
          className={styles.input}
          type="text"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          defaultValue={state.identifier ?? ""}
          key={state.identifier ?? ""}
          aria-describedby={state.error ? "identifier-hint login-error" : "identifier-hint"}
          aria-invalid={state.error ? true : undefined}
        />
        <span id="identifier-hint" className={styles.hint}>
          {t.identifierHint}
        </span>
      </div>

      <div className={styles.field}>
        <label htmlFor="password" className={styles.label}>
          {t.passwordLabel}
        </label>
        <div className={styles.passwordRow}>
          <input
            id="password"
            name="password"
            className={styles.input}
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            aria-invalid={state.error ? true : undefined}
          />
          <button
            type="button"
            className={styles.toggle}
            onClick={() => setShowPassword((v) => !v)}
            aria-pressed={showPassword}
            aria-controls="password"
          >
            {showPassword ? t.hidePassword : t.showPassword}
          </button>
        </div>
      </div>

      <button type="submit" className={styles.submit} disabled={pending}>
        {pending ? t.submitting : t.submit}
      </button>
    </form>
  );
}
