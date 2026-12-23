"use client";
// Fields of the "new group" form, shared by /orgs (create) and /admin (register).
import { en } from "@/messages/en";
import ui from "./ui.module.css";

const t = en.groups;

type Errors = Partial<Record<string, string>>;

function Field({
  id,
  name,
  label,
  hint,
  error,
  optional,
  ...input
}: {
  id: string;
  name: string;
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={ui.field}>
      <label htmlFor={id} className={ui.label}>
        {label} {optional && <span className={ui.optional}>{en.form.optional}</span>}
      </label>
      <input id={id} name={name} className={ui.input} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...input} />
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
}

function nextMonth(): string {
  const d = new Date();
  const n = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  return `${n.getUTCFullYear()}-${String(n.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function GroupFields({
  errors = {},
  plans,
  withChairman = false,
}: {
  errors?: Errors;
  /** Shown only to the super admin, who chooses the plan. */
  plans?: { id: string; name: string }[];
  withChairman?: boolean;
}) {
  return (
    <>
      <fieldset className={ui.form} style={{ border: "none" }}>
        <legend className={ui.label}>{t.sections.group}</legend>
        <Field id="g-name" name="name" label={t.fields.name} error={errors.name} required autoComplete="off" />
        <div className={ui.row}>
          <Field
            id="g-code"
            name="code"
            label={t.fields.code}
            hint={t.fields.codeHint}
            error={errors.code}
            required
            autoComplete="off"
            autoCapitalize="characters"
            maxLength={12}
          />
          <Field
            id="g-start"
            name="start"
            type="month"
            label={t.fields.start}
            hint={t.fields.startHint}
            error={errors.start}
            defaultValue={nextMonth()}
            required
          />
        </div>
        {plans && (
          <div className={ui.field}>
            <label htmlFor="g-plan" className={ui.label}>
              {t.fields.plan}
            </label>
            <select id="g-plan" name="plan" className={ui.input} defaultValue={plans[0]?.id} aria-invalid={errors.plan ? true : undefined}>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {errors.plan && <span className={ui.fieldError}>{errors.plan}</span>}
          </div>
        )}
      </fieldset>

      <fieldset className={ui.form} style={{ border: "none" }}>
        <legend className={ui.label}>{t.sections.rules}</legend>
        <div className={ui.row}>
          <Field id="g-saving" name="monthlySaving" label={t.fields.monthlySaving} error={errors.monthlySaving} inputMode="numeric" required />
          <Field
            id="g-rate"
            name="loanRate"
            label={t.fields.loanRate}
            hint={t.fields.loanRateHint}
            error={errors.loanRate}
            inputMode="decimal"
            defaultValue="5"
            required
          />
        </div>
        <div className={ui.row}>
          <Field
            id="g-amande"
            name="lateSavingAmande"
            label={t.fields.lateSavingAmande}
            error={errors.lateSavingAmande}
            inputMode="numeric"
            defaultValue="0"
            required
          />
          <Field
            id="g-loan-amande"
            name="loanAmandeRate"
            label={t.fields.loanAmandeRate}
            hint={t.fields.loanAmandeRateHint}
            error={errors.loanAmandeRate}
            inputMode="decimal"
            defaultValue="5"
            required
          />
        </div>
      </fieldset>

      {withChairman && (
        <fieldset className={ui.form} style={{ border: "none" }}>
          <legend className={ui.label}>{t.sections.chairman}</legend>
          <Field id="g-ch-name" name="chairmanName" label={t.fields.chairmanName} error={errors.chairmanName} required autoComplete="off" />
          <div className={ui.row}>
            <div className={ui.field}>
              <label htmlFor="g-ch-phone" className={ui.label}>
                {t.fields.chairmanPhone}
              </label>
              <div className={ui.prefixed}>
                <span className={ui.prefix}>+250</span>
                <input
                  id="g-ch-phone"
                  name="chairmanPhone"
                  type="tel"
                  inputMode="tel"
                  className={ui.input}
                  required
                  autoComplete="off"
                  aria-invalid={errors.chairmanPhone ? true : undefined}
                  aria-describedby={errors.chairmanPhone ? "g-ch-phone-error" : undefined}
                />
              </div>
              {errors.chairmanPhone && (
                <span id="g-ch-phone-error" className={ui.fieldError}>
                  {errors.chairmanPhone}
                </span>
              )}
            </div>
            <Field
              id="g-ch-email"
              name="chairmanEmail"
              type="email"
              label={t.fields.chairmanEmail}
              error={errors.chairmanEmail}
              optional
              autoComplete="off"
            />
          </div>
        </fieldset>
      )}
    </>
  );
}
