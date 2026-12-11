import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor } from "../../src/utils/cursorPagination.js";
import { monthRangeIST } from "../../src/utils/dates.js";
import { registerSchema } from "../../src/schemas/auth.schema.js";
import { canTransition } from "../../src/services/transactionState.js";

describe("transaction state machine", () => {
  it.each([
    ["PENDING", "SUCCESS"],
    ["PENDING", "FAILED"],
    ["SUCCESS", "REVERSED"],
  ] as const)("allows %s -> %s", (from, to) => {
    expect(canTransition(from, to)).toBe(true);
  });

  it.each([
    ["SUCCESS", "PENDING"],
    ["SUCCESS", "FAILED"],
    ["FAILED", "SUCCESS"],
    ["REVERSED", "SUCCESS"],
    ["PENDING", "REVERSED"],
    ["FAILED", "REVERSED"],
  ] as const)("rejects %s -> %s", (from, to) => {
    expect(canTransition(from, to)).toBe(false);
  });

  it("never allows a status to move to itself", () => {
    for (const s of ["PENDING", "SUCCESS", "FAILED", "REVERSED"] as const) {
      expect(canTransition(s, s)).toBe(false);
    }
  });
});

describe("cursor", () => {
  it("round-trips an id", () => {
    const id = "3f8b1c2e-1111-4222-8333-444455556666";
    expect(decodeCursor(encodeCursor(id))).toBe(id);
  });
});

describe("monthRangeIST", () => {
  it("starts and ends at midnight IST (18:30 UTC the day before)", () => {
    const { start, end } = monthRangeIST("2026-12");
    expect(start.toISOString()).toBe("2026-11-30T18:30:00.000Z");
    expect(end.toISOString()).toBe("2026-12-31T18:30:00.000Z");
  });

  it("handles the year boundary", () => {
    expect(monthRangeIST("2026-12").end.toISOString()).toBe(monthRangeIST("2027-01").start.toISOString());
  });
});

describe("registerSchema", () => {
  const valid = { name: "Vanisha", phone: "7088550365", password: "password123" };

  it("accepts valid input and trims the name", () => {
    const r = registerSchema.safeParse({ body: { ...valid, name: "  Vanisha  " } });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.body.name).toBe("Vanisha");
  });

  it.each([
    ["phone starting with 5", { phone: "5088550365" }],
    ["short phone", { phone: "70885503" }],
    ["short password", { password: "short" }],
    ["password over 72 characters", { password: "x".repeat(73) }],
  ])("rejects %s", (_label, override) => {
    expect(registerSchema.safeParse({ body: { ...valid, ...override } }).success).toBe(false);
  });
});