// The public page. Static: no login, no database. Following CLAUDE.md "Public page",
// it has no testimonials, "Trusted by" names, accuracy claims, group figures or prices,
// and every link points to a page that exists.
import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { ArrowRightIcon, BankIcon, ChartIcon, CheckIcon, GridIcon, ListIcon, LockIcon, UsersIcon } from "@/components/icons";
import { Reveal } from "@/components/Reveal";
import { en } from "@/messages/en";
import styles from "./page.module.css";

const t = en.home;

export const metadata: Metadata = { title: { absolute: `${en.appName} · ${t.title}` }, description: t.hero.lead };

const FEATURE_ICONS = [ListIcon, BankIcon, ChartIcon, GridIcon, UsersIcon, LockIcon];

export default function Home() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/" className={styles.logo}>
            <span className={styles.logoCircle} aria-hidden="true">
              IK
            </span>
            {en.appName}
          </Link>
          <nav aria-label={t.nav.label} className={styles.nav}>
            <a href="#how">{t.nav.how}</a>
            <a href="#features">{t.nav.features}</a>
            <a href="#faq">{t.nav.faq}</a>
          </nav>
          <Link href="/login" className={styles.signIn}>
            {t.nav.signIn}
          </Link>
        </div>
      </header>

      <main>
        <section className={styles.hero}>
          <div className={styles.heroInner}>
            <div className={styles.heroText}>
              <p className={`${styles.heroBadge} ${styles.enter}`}>
                <span className={styles.dot} aria-hidden="true" />
                {t.hero.badge}
              </p>
              <h1 className={`${styles.heroTitle} ${styles.enter}`} style={{ "--d": "80ms" } as CSSProperties}>
                {t.hero.titleStart}
                <span className={styles.highlight}>{t.hero.titleHighlight}</span>
                {t.hero.titleEnd}
              </h1>
              <p className={`${styles.heroLead} ${styles.enter}`} style={{ "--d": "160ms" } as CSSProperties}>
                {t.hero.lead}
              </p>
              <div className={`${styles.heroActions} ${styles.enter}`} style={{ "--d": "240ms" } as CSSProperties}>
                <Link href="/login" className={`${styles.button} ${styles.buttonDark}`}>
                  {t.hero.cta}
                  <ArrowRightIcon size={18} />
                </Link>
                <a href="#how" className={`${styles.button} ${styles.buttonOutline}`}>
                  {t.hero.howLink}
                </a>
              </div>
              <ul className={`${styles.points} ${styles.enter}`} style={{ "--d": "320ms" } as CSSProperties}>
                {t.hero.points.map((p) => (
                  <li key={p}>
                    <CheckIcon size={18} />
                    {p}
                  </li>
                ))}
              </ul>
              <p className={`${styles.heroNote} ${styles.enter}`} style={{ "--d": "400ms" } as CSSProperties}>
                <LockIcon size={16} /> {t.hero.records}
              </p>
            </div>
            <Preview />
          </div>
        </section>

        <section id="how" className={styles.section} aria-labelledby="how-title">
          <div className={styles.inner}>
            <h2 id="how-title" className={styles.sectionTitle}>
              {t.how.title}
            </h2>
            <p className={styles.sectionLead}>{t.how.lead}</p>
            <ol className={styles.steps}>
              {t.how.steps.map((step, i) => (
                <Reveal as="li" key={step.title} className={styles.step} delay={i * 100}>
                  <span className={styles.stepNumber} aria-hidden="true">
                    {i + 1}
                  </span>
                  <h3 className={styles.cardTitle}>{step.title}</h3>
                  <p className={styles.cardBody}>{step.body}</p>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        <section id="features" className={`${styles.section} ${styles.sectionAlt}`} aria-labelledby="features-title">
          <div className={styles.inner}>
            <h2 id="features-title" className={styles.sectionTitle}>
              {t.features.title}
            </h2>
            <ul className={styles.features}>
              {t.features.items.map((item, i) => {
                const Icon = FEATURE_ICONS[i] ?? ListIcon;
                return (
                  <Reveal as="li" key={item.title} className={styles.feature} delay={(i % 3) * 100}>
                    <span className={styles.featureIcon}>
                      <Icon />
                    </span>
                    <h3 className={styles.cardTitle}>{item.title}</h3>
                    <p className={styles.cardBody}>{item.body}</p>
                  </Reveal>
                );
              })}
            </ul>
          </div>
        </section>

        <section id="faq" className={styles.section} aria-labelledby="faq-title">
          <div className={`${styles.inner} ${styles.narrow}`}>
            <h2 id="faq-title" className={styles.sectionTitle}>
              {t.faq.title}
            </h2>
            <Reveal className={styles.faq}>
              {t.faq.items.map((item) => (
                <details key={item.q} className={styles.question}>
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </Reveal>
          </div>
        </section>

        <section className={styles.final} aria-labelledby="final-title">
          <Reveal className={`${styles.inner} ${styles.narrow} ${styles.finalBox}`}>
            <h2 id="final-title" className={styles.finalTitle}>
              {t.final.title}
            </h2>
            <p className={styles.finalBody}>{t.final.body}</p>
            <Link href="/login" className={`${styles.button} ${styles.buttonLight}`}>
              {t.final.cta}
              <ArrowRightIcon size={18} />
            </Link>
            <p className={styles.finalNote}>{t.hero.note}</p>
          </Reveal>
        </section>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div>
            <p className={styles.footerLogo}>{en.appName}</p>
            <p>{t.footer.tagline}</p>
          </div>
          <nav aria-label={t.nav.label} className={styles.footerNav}>
            <a href="#how">{t.nav.how}</a>
            <a href="#features">{t.nav.features}</a>
            <a href="#faq">{t.nav.faq}</a>
            <Link href="/login">{t.nav.signIn}</Link>
          </nav>
          <p className={styles.copyright}>{t.footer.copyright(2026)}</p>
        </div>
      </footer>
    </div>
  );
}

/** A drawing of the dashboard, with no real or invented figures (CLAUDE.md "Public page"). */
function Preview() {
  const p = t.hero.preview;
  const bars = [55, 48, 62, 52, 58, 78, 50, 50, 66, 36, 18, 0];
  return (
    <figure className={styles.preview} aria-label={t.hero.previewLabel}>
      <div className={styles.previewCard}>
        <div className={styles.browser} aria-hidden="true">
          <span />
          <span />
          <span />
          <span className={styles.address}>ikibina.com</span>
        </div>
        <div className={styles.tiles}>
          <div className={styles.tile}>
            <span className={styles.tileLabel}>{p.savings}</span>
            <span className={`${styles.line} ${styles.lineWide}`} />
          </div>
          <div className={styles.tile}>
            <span className={styles.tileLabel}>{p.loans}</span>
            <span className={`${styles.line} ${styles.lineWide}`} />
          </div>
        </div>
        <div className={styles.rows}>
          <div className={styles.rowHead}>
            <span>{p.members}</span>
            <span>{p.status}</span>
          </div>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={styles.row}>
              <span className={`${styles.miniAvatar} ${styles[`av${i}`]}`} aria-hidden="true" />
              <span className={styles.line} style={{ width: `${[52, 40, 46, 36][i]}%` }} />
              <span className={i === 2 ? styles.miniPending : styles.miniConfirmed}>{i === 2 ? p.pending : p.confirmed}</span>
            </div>
          ))}
        </div>
        <p className={styles.tileLabel}>{p.chart}</p>
        <div className={styles.bars} aria-hidden="true">
          {bars.map((h, i) => (
            <span key={i} style={{ "--h": `${h}%`, "--i": i } as CSSProperties} />
          ))}
        </div>
      </div>
      <div className={styles.floatChip} aria-hidden="true">
        <CheckIcon size={16} />
        {p.confirmed}
      </div>
    </figure>
  );
}
