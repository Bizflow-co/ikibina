// Loan approval rules (RULES.md §6 "Loan approval"). Pure, so they are tested alone
// and the server actions only apply them.
import type { LoanRequestStatus, Role } from "@/generated/prisma/enums";

export interface ApprovalState {
  status: LoanRequestStatus;
  /** The borrower's role in the group. */
  borrowerRole: Role;
  borrowerMembershipId: string;
  chairmanApproved: boolean;
  treasurerApproved: boolean;
}

export type ApproveRefusal = "not-admin" | "own-loan" | "not-pending" | "already-approved" | "note-required";

/** Which approval the actor gives: their own role's, or the board's decision. */
export type ApprovalKind = "chairman" | "treasurer" | "board";

/**
 * Who may approve, and how. The Chairman and the Treasurer each approve. Nobody approves
 * their own loan. When the borrower is the Chairman or the Treasurer, the other one
 * records the board's decision, which needs a note.
 */
export function approval(
  actor: { role: Role; membershipId: string },
  req: ApprovalState,
  note: string,
): { ok: true; kind: ApprovalKind } | { ok: false; refusal: ApproveRefusal } {
  if (actor.role !== "CHAIRMAN" && actor.role !== "TREASURER") return { ok: false, refusal: "not-admin" };
  if (actor.membershipId === req.borrowerMembershipId) return { ok: false, refusal: "own-loan" };
  if (req.status !== "PENDING") return { ok: false, refusal: "not-pending" };
  if (boardDecides(req.borrowerRole)) {
    if (note.trim().length < 3) return { ok: false, refusal: "note-required" };
    return { ok: true, kind: "board" };
  }
  if (actor.role === "CHAIRMAN") {
    return req.chairmanApproved ? { ok: false, refusal: "already-approved" } : { ok: true, kind: "chairman" };
  }
  return req.treasurerApproved ? { ok: false, refusal: "already-approved" } : { ok: true, kind: "treasurer" };
}

/** A Chairman's or Treasurer's own loan is decided by the board, recorded by the other admin. */
export function boardDecides(borrowerRole: Role): boolean {
  return borrowerRole === "CHAIRMAN" || borrowerRole === "TREASURER";
}

/** Approved once both have approved, or once the board's decision is recorded. */
export function isFullyApproved(state: { chairmanApproved: boolean; treasurerApproved: boolean; board: boolean }): boolean {
  return state.board || (state.chairmanApproved && state.treasurerApproved);
}

/** Reject: Chairman or Treasurer, not their own loan, while still pending. */
export function canReject(actor: { role: Role; membershipId: string }, req: Pick<ApprovalState, "status" | "borrowerMembershipId">) {
  if (actor.role !== "CHAIRMAN" && actor.role !== "TREASURER") return false;
  if (actor.membershipId === req.borrowerMembershipId) return false;
  return req.status === "PENDING";
}

/** Cancel: the borrower, or an admin, before the money is paid out. */
export function canCancel(
  actor: { role: Role; membershipId: string },
  req: Pick<ApprovalState, "status" | "borrowerMembershipId">,
) {
  if (req.status !== "PENDING" && req.status !== "APPROVED") return false;
  return actor.membershipId === req.borrowerMembershipId || actor.role === "CHAIRMAN" || actor.role === "TREASURER";
}

/** Pay out: the Treasurer, who holds the money, once the loan is approved. */
export function canPayOut(actor: { role: Role }, req: Pick<ApprovalState, "status">) {
  return actor.role === "TREASURER" && req.status === "APPROVED";
}

/** No loan limit (RULES.md question 6): only the cash the group holds. */
export function cashCovers(cashAvailable: number, amount: number): boolean {
  return amount > 0 && amount <= cashAvailable;
}
