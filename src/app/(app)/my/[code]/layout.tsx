// The member frame: sidebar plus page. Each page still checks permissions itself.
import { Suspense } from "react";
import frame from "@/components/Frame.module.css";
import { Sidebar } from "@/components/Sidebar";
import { SignOutButton } from "@/components/SignOutButton";
import { ToastProvider } from "@/components/Toast";
import { en } from "@/messages/en";
import { requireMembership } from "@/server/access";

async function MySidebar({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { user, organisation, membership } = await requireMembership(code);
  return (
    <Sidebar
      contextLabel={en.nav.organisation}
      contextName={organisation.name}
      links={[
        { href: `/my/${organisation.code}`, label: en.nav.myOverview, icon: "home", exact: true },
        { href: `/my/${organisation.code}/loans`, label: en.nav.myLoans, icon: "bank" },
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

export default function MyLayout({ children, params }: LayoutProps<"/my/[code]">) {
  return (
    <ToastProvider>
      <Suspense fallback={<div className={frame.sidebarSkeleton} aria-hidden="true" />}>
        <MySidebar params={params} />
      </Suspense>
      <main className={frame.main}>{children}</main>
    </ToastProvider>
  );
}
