"use client";
// The money rules form. The server checks the role and the numbers again.
import { useActionState, useEffect } from "react";
import { useToast } from "@/components/Toast";
import ui from "@/components/ui.module.css";
import { en } from "@/messages/en";
import { updateRules, type RulesField, type RulesState } from "@/server/settings";

const t = en.settings;

export interface RulesValues {
  monthlySaving: number;
  loanRate: string;
  lateSavingAmande: number;
  loanAmandeRate: string;
}

export function RulesForm({ code, values }: { code: string; values: RulesValues }) {
  const toast = useToast();
  const [state, action, pending] = useActionState(updateRules.bind(null, code), {} as RulesState);
  useEffect(() => {
    if (state.ok) toast(t.saved);
  }, [state, toast]);
  const fe = state.fieldErrors ?? {};

  const field = (name: RulesField, defaultValue: string | number, hint?: string) => {
    const id = `rules-${name}`;
    const error = fe[name];
    const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
    return (
      <div className={ui.field}>
        <label htmlFor={id} className={ui.label}>
          {t.fields[name]}
        </label>
        <input
          id={id}
          name={name}
          inputMode="decimal"
          autoComplete="off"
          defaultValue={defaultValue}
          className={ui.input}
          aria-invalid={error ? true : undefined}
          aria-describedby={described}
          required
        />
        {hint && (
          <span id={`${id}-hint`} className={ui.hint}>
            {hint}
          </span>
        )}
        {error && (
          <span id={`${id}-error`} className={ui.fieldError}>
            {error}
          </span>
        )}
      </div>
    );
  };

  return (
    <form action={action} className={ui.form} noValidate>
      {state.error && (
        <p className={ui.alert} role="alert">
          {state.error}
        </p>
      )}
      {field("monthlySaving", values.monthlySaving)}
      {field("loanRate", values.loanRate)}
      {field("lateSavingAmande", values.lateSavingAmande)}
      {field("loanAmandeRate", values.loanAmandeRate, t.fields.loanAmandeRateHint)}
      <div className={ui.actions}>
        <button type="submit" className={`${ui.button} ${ui.primary}`} disabled={pending}>
          {pending ? en.form.saving : t.save}
        </button>
      </div>
    </form>
  );
}
