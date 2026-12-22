import { Suspense } from "react";
import { en } from "@/messages/en";
import { requireMembership } from "@/server/access";
import { NarrowPage, PageSkeleton, Placeholder } from "../../placeholder";

async function MyBody({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // Any active member of this group, seeing only their own records.
  const { user, organisation } = await requireMembership(code);
  return <Placeholder heading={en.myHome.heading(organisation.name)} userName={user.name} />;
}

export default function MyPage({ params }: PageProps<"/my/[code]">) {
  return (
    <NarrowPage>
      <Suspense fallback={<PageSkeleton />}>
        <MyBody params={params} />
      </Suspense>
    </NarrowPage>
  );
}
