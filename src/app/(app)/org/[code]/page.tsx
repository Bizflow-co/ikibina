import { Suspense } from "react";
import { PageHeader } from "@/components/PageHeader";
import ui from "@/components/ui.module.css";
import { en } from "@/messages/en";
import { requireOrgAdmin } from "@/server/access";

async function OrgBody({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // Chairman or Treasurer of this group only. Anyone else gets "not found".
  const { organisation } = await requireOrgAdmin(code);
  return (
    <>
      <PageHeader title={en.nav.overview} sub={organisation.name} />
      {/* The dashboard is built in step 8. */}
      <p className={`${ui.card} ${ui.empty}`}>{en.common.comingSoon}</p>
    </>
  );
}

export default function OrgPage({ params }: PageProps<"/org/[code]">) {
  return (
    <Suspense fallback={<div className={ui.skeleton} style={{ height: 160 }} aria-label={en.common.loading} />}>
      <OrgBody params={params} />
    </Suspense>
  );
}
