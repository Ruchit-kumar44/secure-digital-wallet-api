import { describe, expect, it } from "vitest";
import { prisma } from "../../src/config/prisma.js";
import { runCleanup } from "../../src/jobs/cleanup.js";
import { runReconciliation } from "../../src/jobs/reconcile.js";
import {
  balanceOf,
  createPaymentRequest,
  createUser,
  makeMerchant,
  payRequest,
  transfer,
  walletIdOf,
} from "../helpers/api.js";
import { useIntegrationDb } from "../helpers/hooks.js";

describe("background jobs", () => {
  useIntegrationDb();

  it("expires old pending requests but leaves active and paid ones alone", async () => {
    const merchant = await createUser();
    await makeMerchant(merchant);
    const customer = await createUser({ balance: 50_000 });

    const active = await createPaymentRequest(merchant, 10_000);
    const old = await createPaymentRequest(merchant, 10_000);
    const paid = await createPaymentRequest(merchant, 10_000);
    expect((await payRequest(customer, paid.body.reference)).status).toBe(201);
    await prisma.transaction.update({
      where: { reference: old.body.reference },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const result = await runCleanup();
    expect(result.expiredRequests).toBe(1);

    const status = async (ref: string) =>
      (await prisma.transaction.findUniqueOrThrow({ where: { reference: ref } })).status;
    expect(await status(old.body.reference)).toBe("FAILED");
    expect(await status(active.body.reference)).toBe("PENDING");
    expect(await status(paid.body.reference)).toBe("SUCCESS");
    expect((await payRequest(customer, old.body.reference)).status).toBe(409);
  });

  it("deletes expired idempotency keys and keeps live ones", async () => {
    const alice = await createUser({ balance: 10_000 });
    const bob = await createUser();
    await transfer(alice, bob.phone, 1_000);
    await transfer(alice, bob.phone, 1_000);
    const [first] = await prisma.idempotencyKey.findMany({ where: { endpoint: "POST/transfers" } });
    await prisma.idempotencyKey.update({ where: {id: first.id}, data: { expiresAt: new Date(Date.now() - 1000) } });

    const before = await prisma.idempotencyKey.count();
    const result = await runCleanup();

    expect(result.deletedIdempotencyKeys).toBe(1);
    expect(await prisma.idempotencyKey.count()).toBe(before - 1);
  });
});

describe("reconciliation", () => {
  useIntegrationDb();

  it("passes on healthy data and detects a tampered balance", async () => {
    const alice = await createUser({ balance: 10_000 });
    const bob = await createUser();
    await transfer(alice, bob.phone, 1_000);

    expect((await runReconciliation()).ok).toBe(true);

    const bobWalletId = await walletIdOf(bob);
    await prisma.wallet.update({ where: { id: bobWalletId }, data: { balance: { increment: 500 } } });
    const broken = await runReconciliation();
    expect(broken.ok).toBe(false);
    expect(broken.checks.filter((c) => !c.passed).map((c) => c.name)).toEqual(
      expect.arrayContaining(["each wallet balance equals the sum of its entries"]),
    );

    // put it back, because the invariants run after every test
    await prisma.wallet.update({ where: { id: bobWalletId }, data: { balance: { decrement: 500 } } });
    expect(await balanceOf(bob)).toBe("1000.00");
  });
});