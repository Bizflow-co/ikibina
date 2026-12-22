"use server";
// A signed-in person creates a group at /orgs and becomes its Chairman.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { en } from "@/messages/en";
import { requireUser } from "@/server/access";
import { prisma } from "@/server/db";
import { createGroupTx, GroupError } from "@/server/group-core";
import { parseGroupForm, type GroupField } from "@/server/group-form";

export interface GroupFormState {
  error?: string;
  fieldErrors?: Partial<Record<GroupField | "chairmanName" | "chairmanPhone" | "chairmanEmail", string>>;
  /** /admin only: the Chairman's invite link, shown once. */
  created?: { code: string; name: string; invite: { url: string; expiresOn: string } | null };
}

/** The plan a self-created group starts on: the cheapest active plan. */
async function starterPlanId(): Promise<string> {
  const plan = await prisma.plan.findFirst({
    where: { active: true },
    orderBy: [{ pricePerMonth: "asc" }, { code: "asc" }],
    select: { id: true },
  });
  return plan?.id ?? "";
}

export async function createGroup(_prev: GroupFormState, formData: FormData): Promise<GroupFormState> {
  const user = await requireUser();
  // The super admin manages groups from /admin and is never a member (CLAUDE.md rule 8).
  if (user.isSuperAdmin) return { error: en.groups.errors.superAdmin };

  const parsed = parseGroupForm(formData, await starterPlanId());
  if (parsed.errors) return { fieldErrors: parsed.errors };

  let code: string;
  try {
    ({ code } = await prisma.$transaction((tx) =>
      createGroupTx(tx, { ...parsed.data, chairmanUserId: user.id, actorId: user.id, now: new Date() }),
    ));
  } catch (error) {
    if (error instanceof GroupError && error.code === "code-taken") return { fieldErrors: { code: en.groups.errors.codeTaken } };
    if (error instanceof GroupError && error.code === "plan-missing") return { error: en.groups.errors.plan };
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      return { fieldErrors: { code: en.groups.errors.codeTaken } };
    }
    console.error("Creating a group failed", error);
    return { error: en.groups.errors.unknown };
  }
  revalidatePath("/orgs");
  redirect(`/org/${code}`);
}
