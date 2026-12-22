// The super admin frame. Each page checks requireSuperAdmin itself.
import { Suspense } from "react";
import frame from "@/components/Frame.module.css";
import { Sidebar } from "@/components/Sidebar";
import { SignOutButton } from "@/components/SignOutButton";
import { ToastProvider } from "@/components/Toast";
import { en } from "@/messages/en";
import { requireSuperAdmin } from "@/server/access";

const t = en.superAdmin;

async function AdminSidebar() {
  const user = await requireSuperAdmin();
  return (
    <Sidebar
      contextLabel={t.area}
      contextName={en.appName}
      links={[
        { href: "/admin", label: t.nav.overview, icon: "home", exact: true },
        { href: "/admin/plans", label: t.nav.plans, icon: "bank" },
        { href: "/admin/activity", label: t.nav.activity, icon: "list" },
      ]}
      accountLinks={[{ href: "/", label: en.nav.website, icon: "globe", exact: true }]}
      userName={user.name}
      roleLabel={t.role}
      signOut={<SignOutButton />}
      accent="admin"
    />
  );
}

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <ToastProvider>
      <Suspense fallback={<div className={frame.sidebarSkeleton} aria-hidden="true" />}>
        <AdminSidebar />
      </Suspense>
      <main className={frame.main}>{children}</main>
    </ToastProvider>
  );
}
