// The admin frame for one group: sidebar plus page. Every page inside still checks
// permissions itself; this layout only draws the frame.
import { Suspense } from "react";
import frame from "@/components/Frame.module.css";
import { Sidebar } from "@/components/Sidebar";
import { SignOutButton } from "@/components/SignOutButton";
import { ToastProvider } from "@/components/Toast";
import { en } from "@/messages/en";
import { requireOrgAdmin } from "@/server/access";
import { prisma } from "@/server/db";

async function OrgSidebar({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { user, organisation, membership } = await requireOrgAdmin(code);
  const base = `/org/${organisation.code}`;
  const activeMembers = await prisma.membership.count({ where: { organisationId: organisation.id, status: "ACTIVE" } });
  return (
    <Sidebar
      contextLabel={en.nav.organisation}
      contextName={organisation.name}
      links={[
        { href: base, label: en.nav.overview, icon: "home", exact: true },
        { href: `${base}/members`, label: en.nav.members, icon: "users", count: activeMembers },
        { href: `${base}/transactions`, label: en.nav.transactions, icon: "list" },
        { href: `${base}/loans`, label: en.nav.loans, icon: "bank" },
        { href: `${base}/periods`, label: en.nav.periods, icon: "lock" },
        { href: `${base}/settings`, label: en.nav.settings, icon: "settings" },
      ]}
      accountLinks={[
        { href: "/orgs", label: en.nav.groups, icon: "grid" },
        { href: "/", label: en.nav.website, icon: "globe", exact: true },
      ]}
      userName={user.name}
      roleLabel={en.orgs.roles[membership.role]}
      signOut={<SignOutButton />}
    />
  );
}

export default function OrgLayout({ children, params }: LayoutProps<"/org/[code]">) {
  return (
    <ToastProvider>
      <Suspense fallback={<div className={frame.sidebarSkeleton} aria-hidden="true" />}>
        <OrgSidebar params={params} />
      </Suspense>
      <main className={frame.main}>{children}</main>
    </ToastProvider>
  );
}
