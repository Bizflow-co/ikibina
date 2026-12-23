import { describe, expect, it } from "vitest";
import type { Role } from "@/generated/prisma/enums";
import { approval, canCancel, canPayOut, canReject, cashCovers, isFullyApproved, type ApprovalState } from "./loan-policy";

const req = (borrowerRole: Role = "MEMBER", extra: Partial<ApprovalState> = {}): ApprovalState => ({
  status: "PENDING",
  borrowerRole,
  borrowerMembershipId: "m-borrower",
  chairmanApproved: false,
  treasurerApproved: false,
  ...extra,
});
const chairman = { role: "CHAIRMAN" as Role, membershipId: "m-chair" };
const treasurer = { role: "TREASURER" as Role, membershipId: "m-treas" };

describe("loan approval", () => {
  it("a member's loan needs the Chairman's and the Treasurer's approval", () => {
    expect(approval(chairman, req(), "")).toEqual({ ok: true, kind: "chairman" });
    expect(approval(treasurer, req(), "")).toEqual({ ok: true, kind: "treasurer" });
    expect(isFullyApproved({ chairmanApproved: true, treasurerApproved: false, board: false })).toBe(false);
    expect(isFullyApproved({ chairmanApproved: true, treasurerApproved: true, board: false })).toBe(true);
  });

  it("nobody approves their own loan", () => {
    const own = { ...req("CHAIRMAN"), borrowerMembershipId: "m-chair" };
    expect(approval(chairman, own, "board met")).toEqual({ ok: false, refusal: "own-loan" });
  });

  it("the Secretary and members cannot approve", () => {
    expect(approval({ role: "SECRETARY", membershipId: "m-sec" }, req(), "")).toEqual({ ok: false, refusal: "not-admin" });
    expect(approval({ role: "MEMBER", membershipId: "m-x" }, req(), "")).toEqual({ ok: false, refusal: "not-admin" });
  });

  it("the same admin cannot approve twice", () => {
    expect(approval(chairman, req("MEMBER", { chairmanApproved: true }), "")).toEqual({ ok: false, refusal: "already-approved" });
  });

  it("the Chairman's or Treasurer's own loan is the board's decision, with a note", () => {
    const chairLoan = { ...req("CHAIRMAN"), borrowerMembershipId: "m-chair" };
    expect(approval(treasurer, chairLoan, "")).toEqual({ ok: false, refusal: "note-required" });
    expect(approval(treasurer, chairLoan, "Board meeting 5 Jan")).toEqual({ ok: true, kind: "board" });
    expect(isFullyApproved({ chairmanApproved: false, treasurerApproved: false, board: true })).toBe(true);
  });

  it("only pending requests can be approved or rejected", () => {
    expect(approval(chairman, req("MEMBER", { status: "APPROVED" }), "")).toEqual({ ok: false, refusal: "not-pending" });
    expect(canReject(chairman, req("MEMBER", { status: "PAID_OUT" }))).toBe(false);
    expect(canReject(chairman, req())).toBe(true);
    expect(canReject({ ...chairman, membershipId: "m-borrower" }, req())).toBe(false);
  });

  it("the borrower or an admin can cancel before payout", () => {
    expect(canCancel({ role: "MEMBER", membershipId: "m-borrower" }, req())).toBe(true);
    expect(canCancel({ role: "MEMBER", membershipId: "m-other" }, req())).toBe(false);
    expect(canCancel(treasurer, req("MEMBER", { status: "APPROVED" }))).toBe(true);
    expect(canCancel(treasurer, req("MEMBER", { status: "PAID_OUT" }))).toBe(false);
  });

  it("only the Treasurer pays out, and only an approved loan", () => {
    expect(canPayOut(treasurer, { status: "APPROVED" })).toBe(true);
    expect(canPayOut(treasurer, { status: "PENDING" })).toBe(false);
    expect(canPayOut(chairman, { status: "APPROVED" })).toBe(false);
  });

  it("refuses a payout bigger than the cash available", () => {
    expect(cashCovers(1_000_000, 1_000_000)).toBe(true);
    expect(cashCovers(1_000_000, 1_000_001)).toBe(false);
    expect(cashCovers(1_000_000, 0)).toBe(false);
    expect(cashCovers(-5, 1)).toBe(false);
  });
});
