import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { prisma } from "../../src/config/prisma.js";
import { api, auth, balanceOf, createUser, transfer } from "../helpers/api.js";
import { useIntegrationDb } from "../helpers/hooks.js";
import { rupeesToPaise } from "../../src/utils/amountConversion.js";

describe("transfers", () => {
  useIntegrationDb();

  it("moves money and writes two balanced ledger entries", async () => {
    const alice = await createUser({ balance: 100000 });
    const bob = await createUser();

    const res = await transfer(alice, bob.phone, 3000);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ type: "TRANSFER", status: "SUCCESS", amount: "3000.00", balance: "97000.00", });
    expect(await balanceOf(alice)).toBe("97000.00");
    expect(await balanceOf(bob)).toBe("3000.00");

    const entries = await prisma.ledgerEntry.findMany({ where: { transaction: { reference: res.body.reference } } });
    expect(entries.map((e) => e.direction).sort()).toEqual(["CREDIT", "DEBIT"]);
  });

  it("accepts a UPI ID as the recipient", async () => {
    const alice = await createUser({ balance: 10_000 });
    const bob = await createUser();
    expect((await transfer(alice, bob.upiId, 1_000)).status).toBe(201);
    expect(await balanceOf(bob)).toBe("1000.00");
  });

  it("records an insufficient-balance attempt as FAILED with no ledger entries", async () => {
    const alice = await createUser({ balance: 1_000 });
    const bob = await createUser();

    const res = await transfer(alice, bob.phone, 5_000);

    expect(res.status).toBe(422);
    const failed = await prisma.transaction.findFirstOrThrow({ where: { status: "FAILED" } });
    expect(failed.failureReason).toBe("Insufficient balance");
    expect(await prisma.ledgerEntry.count({ where: { transactionId: failed.id } })).toBe(0);
    expect(await balanceOf(alice)).toBe("1000.00");
  });

  it("rejects a wrong PIN without moving money", async () => {
    const alice = await createUser({ balance: 10_000 });
    const bob = await createUser();
    expect((await transfer(alice, bob.phone, 100, { pin: "000000" })).status).toBe(403);
    expect(await balanceOf(alice)).toBe("10000.00");
  });

  it("locks the PIN after 5 wrong attempts, even for the correct PIN", async () => {
    const alice = await createUser({ balance: 10_000 });
    const bob = await createUser();

    for (let i = 0; i < 4; i++) {
      expect((await transfer(alice, bob.phone, 100, { pin: "000000" })).status).toBe(403);
    }
    const locked = await transfer(alice, bob.phone, 100, { pin: "000000" });
    expect(locked.status).toBe(429);
    // expect(locked.headers["retry-after"]).toBeDefined();

    expect((await transfer(alice, bob.phone, 100)).status).toBe(429);
    expect(await balanceOf(alice)).toBe("10000.00");
  });

  it("rejects self-transfers, unknown recipients and users without a PIN", async () => {
    const alice = await createUser({ balance: 10_000 });
    const noPin = await createUser({ pin: null, balance: 10_000 });

    expect((await transfer(alice, alice.phone, 100)).status).toBe(400);
    expect((await transfer(alice, "9000000000", 100)).status).toBe(404);
    expect((await transfer(noPin, alice.phone, 100, { pin: "123456" })).status).toBe(403);
  });

  it("requires an Idempotency-Key", async () => {
    const alice = await createUser({ balance: 10_000 });
    const bob = await createUser();
    const res = await api().post("/transfers").set(auth(alice)).send({ to: bob.phone, amount: 100, pin: alice.pin });
    expect(res.status).toBe(400);
  });

  it("replays an identical request instead of paying twice, and rejects key reuse with different content", async () => {
    const alice = await createUser({ balance: 100_000 });
    const bob = await createUser();
    const key = randomUUID();

    const first = await transfer(alice, bob.phone, 3000, { key });
    const second = await transfer(alice, bob.phone, 3000, { key });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body).toEqual(first.body);
    expect(second.headers["idempotent-replayed"]).toBe("true");
    expect(first.headers["idempotent-replayed"]).toBeUndefined();
    expect(await balanceOf(alice)).toBe("97000.00");

    expect((await transfer(alice, bob.phone, 40_000, { key })).status).toBe(422);
  });

  it("blocks large first-time payments, then allows them after a first payment", async () => {
    const alice = await createUser({ balance: 5_000_0 });
    const bob = await createUser();

    expect((await transfer(alice, bob.phone, 50000)).status).toBe(422);
    expect((await transfer(alice, bob.phone, 100)).status).toBe(201);
    expect((await transfer(alice, bob.phone, 30000)).status).toBe(201);
  });
});