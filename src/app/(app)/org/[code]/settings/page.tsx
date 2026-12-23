import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import { Panel, PanelRow } from "@/components/Panel";
import ui from "@/components/ui.module.css";
import { bpToPercent } from "@/lib/groups";
import { formatRWF, periodLabel } from "@/lib/format";
import { en } from "@/messages/en";
import { getGroupRules } from "@/server/queries/settings";
import styles from "../loans/loans.module.css";
import { RulesForm } from "./rules-form";

export const metadata: Metadata = { title: en.settings.pageTitle };

const t = en.settings;

function monthOf(d: Date) {
  return periodLabel({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 });
}

async function SettingsBody({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // Chairman or Treasurer only; everyone else is sent away by this check.
  const { ctx, current, scheduled, nextStart } = await getGroupRules(code);
  const shown = scheduled ?? current;
  const values = {
    monthlySaving: shown?.monthlySaving ?? 0,
    loanRate: bpToPercent(shown?.loanRateBp ?? 0),
    lateSavingAmande: shown?.lateSavingAmande ?? 0,
    loanAmandeRate: bpToPercent(shown?.loanAmandeRateBp ?? 0),
  };

  return (
    <>
      <PageHeader title={t.pageTitle} sub={t.subtitle(ctx.organisation.name)} />
      <PanelRow>
        <Panel title={t.rulesTitle} sub={t.next(monthOf(nextStart))} index={0}>
          <p className={ui.hint} style={{ marginBottom: "var(--space-4)" }}>
            {t.rulesIntro}
          </p>
          {scheduled && (
            <p className={ui.notice} style={{ marginBottom: "var(--space-4)" }}>
              {t.scheduled(monthOf(scheduled.startsOn))}
            </p>
          )}
          <RulesForm code={ctx.organisation.code} values={values} />
        </Panel>
        <Panel title={t.current} index={1}>
          {current ? (
            <dl className={styles.facts}>
              <dt>{t.fields.monthlySaving}</dt>
              <dd className="tabular">{formatRWF(current.monthlySaving)}</dd>
              <dt>{t.fields.loanRate}</dt>
              <dd className="tabular">{bpToPercent(current.loanRateBp)}%</dd>
              <dt>{t.fields.lateSavingAmande}</dt>
              <dd className="tabular">{formatRWF(current.lateSavingAmande)}</dd>
              <dt>{t.fields.loanAmandeRate}</dt>
              <dd className="tabular">{bpToPercent(current.loanAmandeRateBp ?? 0)}%</dd>
            </dl>
          ) : (
            <p className={ui.empty}>{en.loans.errors.noSettings}</p>
          )}
        </Panel>
      </PanelRow>
    </>
  );
}

export default function SettingsPage({ params }: PageProps<"/org/[code]/settings">) {
  return (
    <Suspense fallback={<div className={ui.skeleton} style={{ height: 420 }} aria-label={en.common.loading} />}>
      <SettingsBody params={params} />
    </Suspense>
  );
}
