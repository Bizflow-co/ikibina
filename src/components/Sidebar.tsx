"use client";
// The admin sidebar. Fixed at 1024px and wider; on smaller screens it is a drawer
// opened by the menu button in the top bar (docs/DESIGN.md §1).
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { en } from "@/messages/en";
import { initials } from "@/lib/format";
import { BankIcon, ChartIcon, CloseIcon, CoinsIcon, GlobeIcon, GridIcon, HomeIcon, ListIcon, LockIcon, MenuIcon, SettingsIcon, UsersIcon } from "./icons";
import styles from "./Sidebar.module.css";

const t = en.nav;

/** Icons are named, because a server component cannot pass a component to a client one. */
const ICONS = {
  home: HomeIcon,
  users: UsersIcon,
  list: ListIcon,
  grid: GridIcon,
  bank: BankIcon,
  chart: ChartIcon,
  settings: SettingsIcon,
  coins: CoinsIcon,
  globe: GlobeIcon,
  lock: LockIcon,
};

export interface SidebarLink {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  /** Active only on this exact address, not on the pages under it. */
  exact?: boolean;
  /** A small number after the label, for example how many members. */
  count?: number;
}

export function Sidebar({
  contextLabel,
  contextName,
  links,
  accountLinks = [],
  userName,
  roleLabel,
  signOut,
  accent = "group",
}: {
  /** Small label above the name, for example "Group". */
  contextLabel: string;
  contextName: string;
  links: SidebarLink[];
  accountLinks?: SidebarLink[];
  userName: string;
  roleLabel: string;
  /** The sign out form, rendered on the server. */
  signOut: React.ReactNode;
  /** Purple marks the super admin area (docs/DESIGN.md §2). */
  accent?: "group" | "admin";
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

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

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  const renderLink = ({ href, label, icon, exact, count }: SidebarLink) => {
    const Icon = ICONS[icon];
    const active = isActive(href, exact);
    return (
      <Link
        key={href}
        href={href}
        className={`${styles.link} ${active ? styles.active : ""}`}
        aria-current={active ? "page" : undefined}
      >
        <Icon />
        {label}
        {count !== undefined && <span className={styles.count}>{count}</span>}
      </Link>
    );
  };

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
        <span className={styles.mobileTitle}>{contextName}</span>
      </div>

      {open && <div className={styles.backdrop} onClick={() => setOpen(false)} aria-hidden="true" />}

      <aside id="sidebar" className={`${styles.sidebar} ${open ? styles.open : ""} ${accent === "admin" ? styles.admin : ""}`} aria-label={t.mainMenu}>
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
          <span className={styles.orgLabel}>{contextLabel}</span>
          <span className={styles.orgName}>{contextName}</span>
        </div>

        <nav className={styles.nav}>
          <p className={styles.section}>{t.sections.main}</p>
          {links.map((link) => renderLink(link))}
          {accountLinks.length > 0 && <p className={styles.section}>{t.sections.account}</p>}
          {accountLinks.map((link) => renderLink(link))}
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
