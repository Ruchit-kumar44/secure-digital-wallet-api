import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { prisma } from "../../src/config/prisma.js";
import { api, createUser, transfer } from "../helpers/api.js";
import { useIntegrationDb } from "../helpers/hooks.js";
import { paiseToRupees } from "../../src/utils/amountConversion.js";

describe("audit trail and request ids", () => {
  useIntegrationDb();

  it("records a completed transfer with actor, request id and amount", async () => {
    const alice = await createUser({ balance: 10_000 });
    const bob = await createUser();

    const res = await transfer(alice, bob.phone, 2_500);

    const row = await prisma.auditLog.findFirstOrThrow({ where: { action: "TRANSFER_COMPLETED" } });
    expect(row.userId).toBe(alice.id);
    expect(row.requestId).toBe(res.headers["x-request-id"]);
    expect(row.metadata).toMatchObject({reference: res.body.reference });
  });

  it("does not audit a replayed request a second time", async () => {
    const alice = await createUser({ balance: 10_000 });
    const bob = await createUser();
    const key = randomUUID();
    await transfer(alice, bob.phone, 1_000, { key });
    await transfer(alice, bob.phone, 1_000, { key });
    expect(await prisma.auditLog.count({ where: { action: "TRANSFER_COMPLETED" } })).toBe(1);
  });

  it("records failed logins, with no user for an unknown phone", async () => {
    await api().post("/auth/login").send({ phone: "9000000002", password: "whatever123" });
    const row = await prisma.auditLog.findFirstOrThrow({ where: { action: "AUTH_LOGIN_FAILED" } });
    expect(row.userId).toBeNull();
  });

  
  it("records failed logins, with no user for an unknown phone", async () => {
    await api().post("/auth/login").send({ phone: "9000000002", password: "whatever123" });
    const row = await prisma.auditLog.findFirstOrThrow({ where: { action: "AUTH_LOGIN_FAILED" } });
    expect(row.userId).toBeNull();
  });

  it("is append-only", async () => {
    await createUser();
    const row = await prisma.auditLog.findFirstOrThrow();
    await expect(prisma.auditLog.update({ where: { id: row.id }, data: { action: "TAMPERED" } })).rejects.toThrow();
    await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow();
  });

  it(" X-Request-Id,  and includes it in errors", async () => {
    const error = await api().post("/auth/login").send({ phone: "123", password: "x" });
    console.log("STATUS:", error.status);
    console.log("BODY:", error.body);
    console.log("HEADER:", error.headers["x-request-id"]);
    expect(error.status).toBe(400);
    expect(error.body.requestId).toBeDefined();
    expect(error.body.requestId).toBe(error.headers["x-request-id"]);
  });

  it("returns 400, not 500, for malformed JSON", async () => {
    const res = await api().post("/auth/login").set("Content-Type", "application/json").send("{not json");
    expect(res.status).toBe(400);
  });

})