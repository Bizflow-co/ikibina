// The admin frame for one group: sidebar plus page. Every page inside still checks
// permissions itself; this layout only draws the frame.
import { Suspense } from "react";
import { Sidebar } from "@/components/Sidebar";
import { SignOutButton } from "@/components/SignOutButton";
import { ToastProvider } from "@/components/Toast";
import { en } from "@/messages/en";
import { requireOrgAdmin } from "@/server/access";
import styles from "./org.module.css";

async function OrgSidebar({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const { user, organisation, membership } = await requireOrgAdmin(code);
  return (
    <Sidebar
      code={organisation.code}
      orgName={organisation.name}
      userName={user.name}
      roleLabel={en.orgs.roles[membership.role]}
      signOut={<SignOutButton />}
    />
  );
}

export default function OrgLayout({ children, params }: LayoutProps<"/org/[code]">) {
  return (
    <ToastProvider>
      <Suspense fallback={<div className={styles.sidebarSkeleton} aria-hidden="true" />}>
        <OrgSidebar params={params} />
      </Suspense>
      <main className={styles.main}>{children}</main>
    </ToastProvider>
  );
}
