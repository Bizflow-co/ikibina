import type { Metadata } from "next";
import { Suspense } from "react";
import { en } from "@/messages/en";
import { requireSuperAdmin } from "@/server/access";
import { PageSkeleton, Placeholder } from "../placeholder";

export const metadata: Metadata = { title: en.admin.heading };

async function AdminBody() {
  const user = await requireSuperAdmin();
  return <Placeholder heading={en.admin.heading} userName={user.name} />;
}

export default function AdminPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AdminBody />
    </Suspense>
  );
}
