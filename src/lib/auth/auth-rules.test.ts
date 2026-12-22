import { describe, expect, it } from "vitest";
import { ACCOUNT_RULE, checkBlocked, IP_RULE, recordFailure, type AttemptRecord } from "./attempts";
import { normaliseRwandaPhone, parseIdentifier, placeholderEmailForPhone } from "./identifier";
import { checkInvite, generateInviteToken, hashInviteToken, INVITE_TTL_MS } from "./invite-token";

describe("phone numbers and emails", () => {
  it.each([
    ["0780000104", "+250780000104"],
    ["780000104", "+250780000104"],
    ["250780000104", "+250780000104"],
    ["+250780000104", "+250780000104"],
    ["078 000 0104", "+250780000104"],
    ["+250 (78) 000-0104", "+250780000104"],
  ])("reads %s as %s", (raw, expected) => {
    expect(normaliseRwandaPhone(raw)).toBe(expected);
    expect(parseIdentifier(raw)).toEqual({ kind: "phone", phone: expected });
  });

  it.each(["0680000104", "07800001", "078000010455", "+254780000104", "hello"])("refuses %s", (raw) => {
    expect(parseIdentifier(raw)).toBeNull();
  });

  it("reads emails in lower case", () => {
    expect(parseIdentifier("  Ineza.Kalisa@Example.com ")).toEqual({ kind: "email", email: "ineza.kalisa@example.com" });
    expect(parseIdentifier("not@an")).toBeNull();
  });

  it("gives phone-only people a placeholder email that cannot be delivered", () => {
    expect(placeholderEmailForPhone("+250780000105")).toBe("250780000105@phone.invalid");
  });
});

describe("limiting wrong passwords", () => {
  const minute = 60_000;

  function fail(times: number, start: number, step = minute) {
    let rec: AttemptRecord | null = null;
    for (let i = 0; i < times; i++) rec = recordFailure(rec, start + i * step, ACCOUNT_RULE);
    return rec;
  }

  it("allows 4 wrong tries, then locks the account on the 5th", () => {
    expect(checkBlocked(fail(4, 0), 4 * minute, ACCOUNT_RULE).blocked).toBe(false);
    expect(checkBlocked(fail(5, 0), 4 * minute, ACCOUNT_RULE).blocked).toBe(true);
  });

  it("locks for a full 15 minutes from the 5th wrong try", () => {
    const rec = fail(5, 0); // 5th try at minute 4
    expect(checkBlocked(rec, 4 * minute + 14 * minute, ACCOUNT_RULE)).toEqual({ blocked: true, retryAfterMs: minute });
    expect(checkBlocked(rec, 4 * minute + 15 * minute, ACCOUNT_RULE).blocked).toBe(false);
  });

  it("starts counting again after the window ends", () => {
    const rec = fail(4, 0);
    expect(recordFailure(rec, 30 * minute, ACCOUNT_RULE)).toEqual({ count: 1, windowStart: 30 * minute });
  });

  it("allows more tries per IP address than per account", () => {
    expect(IP_RULE.max).toBe(20);
    expect(ACCOUNT_RULE.max).toBe(5);
    expect(checkBlocked(null, 0, IP_RULE).blocked).toBe(false);
  });
});

describe("invite links", () => {
  const now = new Date("2026-12-22T10:00:00Z");

  it("makes long random tokens and stores only a hash", () => {
    const a = generateInviteToken();
    expect(a.length).toBeGreaterThanOrEqual(43);
    expect(a).not.toBe(generateInviteToken());
    expect(hashInviteToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashInviteToken(a)).not.toContain(a);
  });

  it("works once, for 7 days", () => {
    const expiresAt = new Date(now.getTime() + INVITE_TTL_MS);
    expect(checkInvite({ usedAt: null, expiresAt }, now)).toBe("ok");
    expect(checkInvite({ usedAt: now, expiresAt }, now)).toBe("used");
    expect(checkInvite({ usedAt: null, expiresAt }, expiresAt)).toBe("expired");
    expect(checkInvite(null, now)).toBe("missing");
    expect(INVITE_TTL_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });
});
