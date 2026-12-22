import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Badge, StatusBadge } from "@/components/Badge";
import { PageHeader } from "@/components/PageHeader";
import ui from "@/components/ui.module.css";
import { direction, displayState } from "@/lib/money";
import { formatDate, formatRWF, formatSignedRWF, initials } from "@/lib/format";
import { en } from "@/messages/en";
import { requireOrgAdmin } from "@/server/access";
import { getMemberDetail, listMembers, type MemberDetail } from "@/server/queries/members";
import { AddMemberButton, MemberActions } from "./member-forms";
import styles from "./members.module.css";

export const metadata: Metadata = { title: en.members.pageTitle };

const t = en.members;

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

async function MembersBody({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<Search> }) {
  const [{ code }, sp] = await Promise.all([params, searchParams]);
  const { organisation, membership: me } = await requireOrgAdmin(code);
  const q = one(sp.q).trim().toLowerCase();
  const showInactive = one(sp.inactive) === "1";
  const selectedId = one(sp.m);

  const members = await listMembers(code);
  const activeCount = members.filter((m) => m.status === "ACTIVE").length;
  const visible = members.filter(
    (m) =>
      (showInactive || m.status === "ACTIVE") &&
      (!q || m.name.toLowerCase().includes(q) || (m.phone ?? "").includes(q.replace(/\s/g, ""))),
  );
  const detail = selectedId ? await getMemberDetail(code, selectedId) : null;
  const base = `/org/${organisation.code}/members`;
  /** A link to this page that keeps the search, with some values changed. */
  const keep = (extra: { m?: string; inactive?: boolean }) => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (extra.inactive ?? showInactive) p.set("inactive", "1");
    if (extra.m) p.set("m", extra.m);
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };

  return (
    <>
      <PageHeader
        title={t.pageTitle}
        sub={t.subtitle(organisation.name, activeCount)}
        actions={<AddMemberButton code={organisation.code} />}
      />
      <div className={`${styles.layout} ${detail ? styles.hasDetail : ""}`}>
        <section className={styles.listPanel} aria-label={t.pageTitle}>
          {/* A plain GET form: searching works even before JavaScript loads. */}
          <form className={styles.search} action={base} role="search">
            <label htmlFor="member-q" className="visually-hidden">
              {t.search}
            </label>
            <input id="member-q" name="q" defaultValue={q} placeholder={t.searchPlaceholder} className={ui.input} type="search" />
            {showInactive && <input type="hidden" name="inactive" value="1" />}
            <button type="submit" className={`${ui.button} ${ui.secondary}`}>
              {t.search}
            </button>
          </form>
          <Link className={styles.toggle} href={keep({ inactive: !showInactive, m: selectedId })}>
            <input type="checkbox" readOnly checked={showInactive} tabIndex={-1} aria-hidden="true" /> {t.showInactive}
          </Link>

          {members.length === 0 ? (
            <p className={ui.empty}>{t.empty}</p>
          ) : visible.length === 0 ? (
            <p className={ui.empty}>{t.noMatch}</p>
          ) : (
            <ul className={styles.list}>
              {visible.map((m) => (
                <li key={m.id}>
                  <Link
                    href={keep({ m: m.id })}
                    className={`${styles.item} ${m.id === selectedId ? styles.selected : ""}`}
                    aria-current={m.id === selectedId ? "true" : undefined}
                  >
                    <span className={styles.avatar} aria-hidden="true">
                      {initials(m.name)}
                    </span>
                    <span className={styles.itemText}>
                      <span className={styles.itemName}>{m.name}</span>
                      <span className={styles.itemSub}>
                        {t.number(m.memberNumber)} · {en.orgs.roles[m.role]}
                      </span>
                    </span>
                    {m.status === "INACTIVE" && <Badge>{t.inactive}</Badge>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={styles.detailPanel} aria-live="polite">
          {detail ? (
            <Detail detail={detail} code={organisation.code} backHref={keep({})} isMe={detail.id === me.id} />
          ) : (
            <p className={ui.empty}>{selectedId ? t.noMatch : t.selectHint}</p>
          )}
        </section>
      </div>
    </>
  );
}

function Detail({ detail: d, code, backHref, isMe }: { detail: MemberDetail; code: string; backHref: string; isMe: boolean }) {
  return (
    <div className={styles.detail}>
      <Link href={backHref} className={styles.back}>
        ← {en.form.back}
      </Link>
      <div className={styles.detailHead}>
        <span className={`${styles.avatar} ${styles.avatarLarge}`} aria-hidden="true">
          {initials(d.name)}
        </span>
        <div>
          <h2 className={styles.detailName}>{d.name}</h2>
          <p className={styles.itemSub}>
            {t.number(d.memberNumber)} · {en.orgs.roles[d.role]}
          </p>
          <div className={styles.badges}>
            {d.status === "INACTIVE" && <Badge>{t.inactive}</Badge>}
            {!d.hasLogin && <Badge tone="pending">{t.noLogin}</Badge>}
          </div>
        </div>
      </div>

      <dl className={styles.facts}>
        <div>
          <dt>{t.fields.phone}</dt>
          <dd>{d.phone ?? "—"}</dd>
        </div>
        <div>
          <dt>{t.fields.email}</dt>
          <dd>{d.email ?? "—"}</dd>
        </div>
        <div>
          <dt>{t.fields.joinedOn}</dt>
          <dd>{formatDate(d.joinedOn)}</dd>
        </div>
        {d.leftOn && (
          <div>
            <dt>{t.inactive}</dt>
            <dd>{formatDate(d.leftOn)}</dd>
          </div>
        )}
      </dl>

      <div className={styles.money}>
        <div className={styles.moneyBox}>
          <p className={styles.moneyLabel}>{t.details.shares}</p>
          <p className={`${styles.moneyValue} tabular`}>{d.shares === null ? "—" : formatRWF(d.shares)}</p>
          <p className={styles.itemSub}>{t.details.sharesHint}</p>
        </div>
        {d.pending.count > 0 && (
          <div className={`${styles.moneyBox} ${styles.pendingBox}`}>
            <p className={styles.moneyLabel}>{t.details.pending}</p>
            <p className={`${styles.moneyValue} tabular`}>{formatRWF(d.pending.amount)}</p>
            <p className={styles.itemSub}>{t.details.pendingCount(d.pending.count)}</p>
          </div>
        )}
      </div>

      <MemberActions
        code={code}
        member={{ id: d.id, name: d.name, phone: d.phone, email: d.email, status: d.status, hasLogin: d.hasLogin, inOtherGroups: d.inOtherGroups }}
        isMe={isMe}
      />

      <h3 className={styles.subheading}>{t.details.recent}</h3>
      {d.recent.length === 0 ? (
        <p className={ui.empty}>{t.details.noRecords}</p>
      ) : (
        <ul className={styles.records}>
          {d.recent.map((r) => (
            <li key={r.id}>
              <Link href={`/org/${code}/transactions?tx=${r.id}&member=${d.id}`} className={styles.record}>
                <span>
                  <span className={styles.itemName}>{en.types[r.type]}</span>
                  <span className={styles.itemSub}>{formatDate(r.occurredOn)}</span>
                </span>
                <span className={styles.recordRight}>
                  <span className={`${ui.money} ${direction(r.type) === "in" ? ui.moneyIn : ui.moneyOut}`}>
                    {formatSignedRWF(r.amount, direction(r.type))}
                  </span>
                  <StatusBadge state={displayState(r)} />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href={`/org/${code}/transactions?member=${d.id}`} className={styles.viewAll}>
        {t.details.viewAll} →
      </Link>
    </div>
  );
}

export default function MembersPage({ params, searchParams }: PageProps<"/org/[code]/members">) {
  return (
    <Suspense fallback={<div className={ui.skeleton} style={{ height: 420 }} aria-label={en.common.loading} />}>
      <MembersBody params={params} searchParams={searchParams} />
    </Suspense>
  );
}
