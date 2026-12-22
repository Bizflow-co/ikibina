"use client";
// The admin sidebar. Fixed at 1024px and wider; on smaller screens it is a drawer
// opened by the menu button in the top bar (docs/DESIGN.md §1).
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { en } from "@/messages/en";
import { initials } from "@/lib/format";
import { CloseIcon, GridIcon, HomeIcon, ListIcon, MenuIcon, UsersIcon } from "./icons";
import styles from "./Sidebar.module.css";

const t = en.nav;

export function Sidebar({
  code,
  orgName,
  userName,
  roleLabel,
  signOut,
}: {
  code: string;
  orgName: string;
  userName: string;
  roleLabel: string;
  /** The sign out form, rendered on the server. */
  signOut: React.ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const base = `/org/${code}`;

  // Close the drawer after moving to another page.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const links = [
    { href: base, label: t.overview, icon: HomeIcon, exact: true },
    { href: `${base}/members`, label: t.members, icon: UsersIcon },
    { href: `${base}/transactions`, label: t.transactions, icon: ListIcon },
  ];

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      <div className={styles.mobileBar}>
        <button
          type="button"
          className={styles.menuButton}
          aria-label={t.openMenu}
          aria-expanded={open}
          aria-controls="sidebar"
          onClick={() => setOpen(true)}
        >
          <MenuIcon />
        </button>
        <span className={styles.mobileTitle}>{orgName}</span>
      </div>

      {open && <div className={styles.backdrop} onClick={() => setOpen(false)} aria-hidden="true" />}

      <aside id="sidebar" className={`${styles.sidebar} ${open ? styles.open : ""}`} aria-label={t.mainMenu}>
        <div className={styles.logo}>
          <span className={styles.logoCircle} aria-hidden="true">
            IK
          </span>
          <span className={styles.logoName}>{en.appName}</span>
          <button
            type="button"
            className={styles.closeButton}
            aria-label={t.closeMenu}
            onClick={() => setOpen(false)}
          >
            <CloseIcon />
          </button>
        </div>

        <div className={styles.org}>
          <span className={styles.orgLabel}>{t.organisation}</span>
          <span className={styles.orgName}>{orgName}</span>
        </div>

        <nav className={styles.nav}>
          <p className={styles.section}>{t.sections.main}</p>
          {links.map(({ href, label, icon: Icon, exact }) => (
            <Link
              key={href}
              href={href}
              className={`${styles.link} ${isActive(href, exact) ? styles.active : ""}`}
              aria-current={isActive(href, exact) ? "page" : undefined}
            >
              <Icon />
              {label}
            </Link>
          ))}
          <p className={styles.section}>{t.sections.account}</p>
          <Link href="/orgs" className={styles.link}>
            <GridIcon />
            {t.groups}
          </Link>
        </nav>

        <div className={styles.bottom}>
          <div className={styles.user}>
            <span className={styles.avatar} aria-hidden="true">
              {initials(userName)}
            </span>
            <span className={styles.userInfo}>
              <span className={styles.userName}>{userName}</span>
              <span className={styles.userRole}>{roleLabel}</span>
            </span>
          </div>
          {signOut}
        </div>
      </aside>
    </>
  );
}
