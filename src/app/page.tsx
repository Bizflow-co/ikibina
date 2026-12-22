// The public page. Static: no login, no database. Following CLAUDE.md "Public page",
// it has no testimonials, "Trusted by" names, accuracy claims, group figures or prices,
// and every link points to a page that exists.
import type { Metadata } from "next";
import Link from "next/link";
import { BankIcon, ChartIcon, ListIcon, LockIcon, UsersIcon, GridIcon } from "@/components/icons";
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
            <h1 className={styles.heroTitle}>{t.hero.title}</h1>
            <p className={styles.heroLead}>{t.hero.lead}</p>
            <div className={styles.heroActions}>
              <Link href="/login" className={`${styles.button} ${styles.buttonLight}`}>
                {t.hero.cta}
              </Link>
              <a href="#how" className={`${styles.button} ${styles.buttonGhost}`}>
                {t.hero.howLink}
              </a>
            </div>
            <p className={styles.heroNote}>{t.hero.note}</p>
            <p className={styles.heroNote}>
              <LockIcon size={16} /> {t.hero.records}
            </p>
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
                <li key={step.title} className={styles.step}>
                  <span className={styles.stepNumber} aria-hidden="true">
                    {i + 1}
                  </span>
                  <h3 className={styles.cardTitle}>{step.title}</h3>
                  <p className={styles.cardBody}>{step.body}</p>
                </li>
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
                  <li key={item.title} className={styles.feature}>
                    <span className={styles.featureIcon}>
                      <Icon />
                    </span>
                    <h3 className={styles.cardTitle}>{item.title}</h3>
                    <p className={styles.cardBody}>{item.body}</p>
                  </li>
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
            <div className={styles.faq}>
              {t.faq.items.map((item) => (
                <details key={item.q} className={styles.question}>
                  <summary>{item.q}</summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className={styles.final} aria-labelledby="final-title">
          <div className={`${styles.inner} ${styles.narrow}`}>
            <h2 id="final-title" className={styles.finalTitle}>
              {t.final.title}
            </h2>
            <p className={styles.finalBody}>{t.final.body}</p>
            <Link href="/login" className={`${styles.button} ${styles.buttonLight}`}>
              {t.final.cta}
            </Link>
            <p className={styles.heroNote}>{t.hero.note}</p>
          </div>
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
