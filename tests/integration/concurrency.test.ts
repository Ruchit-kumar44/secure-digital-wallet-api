import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { prisma } from "../../src/config/prisma.js";
import { p2ptransferService } from "../../src/services/p2ptransfer.service.js";
import { walletService } from "../../src/services/wallet.service.js";
import {
  balanceOf,
  createPaymentRequest,
  createUser,
  makeMerchant,
  payRequest,
  refund,
  transfer,
  walletIdOf,
} from "../helpers/api.js";
import { useIntegrationDb } from "../helpers/hooks.js";
import { rupeesToPaise } from "../../src/utils/amountConversion.js";

const fulfilled = (results: PromiseSettledResult<unknown>[]) =>
  results.filter((r) => r.status === "fulfilled").length;

describe("concurrency", () => {
  useIntegrationDb();

  it("never lets parallel payments overspend a wallet", async () => {
    const alice = await createUser({ balance: 100_000 });
    const bob = await createUser();
    const [a, b] = [await walletIdOf(alice), await walletIdOf(bob)];

    const results = await Promise.allSettled(
      Array.from({ length: 40 }, () =>
        p2ptransferService.moveMoney({ senderWalletId: a, receiverWalletId: b, amount: rupeesToPaise(5000) }),
      ),
    );

    expect(fulfilled(results)).toBe(20);
    expect(await balanceOf(alice)).toBe("0.00");
    expect(await balanceOf(bob)).toBe("100000.00");
  });

  it("handles opposite-direction transfers without deadlock failures", async () => {
    const alice = await createUser({ balance: 1_000_00 });
    const bob = await createUser({ balance: 1_000_00 });
    const [a, b] = [await walletIdOf(alice), await walletIdOf(bob)];

    const jobs = [];
    for (let i = 0; i < 25; i++) {
      jobs.push(p2ptransferService.moveMoney({ senderWalletId: a, receiverWalletId: b, amount: rupeesToPaise(100)}));
      jobs.push(p2ptransferService.moveMoney({ senderWalletId: b, receiverWalletId: a, amount: rupeesToPaise(200) }));
    }
    const results = await Promise.allSettled(jobs);

    expect(fulfilled(results)).toBe(50);
    expect(await balanceOf(alice)).toBe("102500.00");
    expect(await balanceOf(bob)).toBe("97500.00");
  });

  it("applies parallel top-ups without losing updates", async () => {
    const alice = await createUser();
    const results = await Promise.allSettled(
      Array.from({ length: 50 }, () => walletService.topUp(alice.id, { amount: 100 })),
    );

    expect(fulfilled(results)).toBe(50);
    expect(await balanceOf(alice)).toBe("5000.00");
  });

  it("executes duplicate requests with the same Idempotency-Key exactly once", async () => {
    const alice = await createUser({ balance: 100000 });
    const bob = await createUser();
    const key = randomUUID();

    const responses = await Promise.all(
      Array.from({ length: 4 }, () => transfer(alice, bob.phone, 5_000, { key })),
    );

    expect(responses.map((r) => r.status)).toEqual([201, 201, 201, 201]);
    expect(responses.filter((r) => r.headers["idempotent-replayed"] === "true")).toHaveLength(3);
    expect(await balanceOf(alice)).toBe("95000.00");
    expect(await prisma.transaction.count({ where: { type: "TRANSFER", status: "SUCCESS" } })).toBe(1);
  });

  it("lets only one of several parallel refunds through", async () => {
    const alice = await createUser({ balance: 100_000 });
    const bob = await createUser();
    const paid = await transfer(alice, bob.phone, 30_00);
    expect(paid.status).toBe(201); // Verify transfer succeeded first

    const responses = await Promise.all(
      Array.from({ length: 4 }, () => refund(bob, paid.body.reference)),
    );

    expect(responses.map((r) => r.status).sort((x, y) => x - y)).toEqual([201, 409, 409, 409]);
    expect(await balanceOf(alice)).toBe("100000.00");
    expect(await balanceOf(bob)).toBe("0.00");
  });

  it("charges only one of ten customers who pay the same payment request", async () => {
    const merchant = await createUser();
    await makeMerchant(merchant);
    const customers = [];
    for (let i = 0; i < 10; i++) customers.push(await createUser({ balance: 50000 }));

    const request = await createPaymentRequest(merchant, 25000);
    expect(request.status).toBe(201);

    const responses = await Promise.all(customers.map((c) => payRequest(c, request.body.reference)));

    expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
    expect(responses.filter((r) => r.status === 409)).toHaveLength(9);
    expect(await balanceOf(merchant)).toBe("25000.00");
    const balances = await Promise.all(customers.map((c) => balanceOf(c)));
    expect(balances.filter((b) => b < "50000.00")).toHaveLength(1);
  });

  it("locks the PIN under parallel guessing", async () => {
    const alice = await createUser({ balance: 10_000 });
    const bob = await createUser();

    const responses = await Promise.all(
      Array.from({ length: 30 }, () => transfer(alice, bob.phone, 100, { pin: "000000" })),
    );

    expect(responses.every((r) => r.status === 403 || r.status === 429)).toBe(true);
    expect(responses.filter((r) => r.status === 403).length).toBeLessThanOrEqual(4);

    const row = await prisma.user.findUniqueOrThrow({ where: { id: alice.id } });
    expect(row.failedPinAttempts).toBe(5);
    expect(row.pinLockedUntil).not.toBeNull();
    expect((await transfer(alice, bob.phone, 100)).status).toBe(429);
  });

  it("enforces the daily sending cap under parallel payments", async () => {
    const alice = await createUser();
    for(let i = 0; i < 4; i++){
      await walletService.topUp(alice.id, { amount: 50000 });
    }
    const bob = await createUser();
    const [a, b] = [await walletIdOf(alice), await walletIdOf(bob)];

    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () =>
        p2ptransferService.moveMoney({ senderWalletId: a, receiverWalletId: b, amount: rupeesToPaise(10000) }),
      ),
    );

    expect(fulfilled(results)).toBe(10);
    expect(await balanceOf(bob)).toBe("100000.00");
  });
});