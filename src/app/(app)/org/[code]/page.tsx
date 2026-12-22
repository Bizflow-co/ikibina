import { Suspense } from "react";
import { en } from "@/messages/en";
import { requireOrgAdmin } from "@/server/access";
import { PageSkeleton, Placeholder } from "../../placeholder";

async function OrgBody({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // Chairman or Treasurer of this group only. Anyone else gets "not found".
  const { user, organisation } = await requireOrgAdmin(code);
  return <Placeholder heading={en.orgHome.heading(organisation.name)} userName={user.name} />;
}

export default function OrgPage({ params }: PageProps<"/org/[code]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <OrgBody params={params} />
    </Suspense>
  );
}
