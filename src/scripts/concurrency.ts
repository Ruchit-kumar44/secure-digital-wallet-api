import { prisma } from "../config/prisma.js";
import { walletService } from "../services/wallet.service.js";
import { p2ptransferService } from "../services/p2ptransfer.service.js";
import { paiseToRupees, rupeesToPaise } from "../utils/amountConversion.js";
import { hashPassword } from "../utils/password.js";
import { makeContext } from "../utils/idempotency.js";
import { refundService } from "../services/refund.service.js";
import { newReference } from "../utils/referenceId.js";
import { paymentService } from "../services/requestPayment.service.js";
import verifyUserPin from "../services/pin.service.js";
import type { AppError } from "../utils/appError.js";

let counter = 0;

async function createUser(name: string, startRupees: number, pin?: string) {
  const phone = `9${String(Date.now()).slice(-8)}${counter++}`;
  const user = await prisma.user.create({
    data: {
      name,
      phone,
      upiId: `${phone}@paywallet`,
      passwordHash: "not-used",
      pinHash: pin ? await hashPassword(pin) : null,
      wallet: { create: {} },
    },
    include: { wallet: true },
  });
  if (startRupees > 0)
    await walletService.topUp(user.id, { amount: startRupees });
  return { id: user.id, phone, walletId: user.wallet!.id };
}

//findUniqueAndThrow Fetch the updated row inside `current transaction tx`
async function balanceOf(walletId: string) {
  return (await prisma.wallet.findUniqueOrThrow({ where: { id: walletId } })).balance;
}

function summarize(results: PromiseSettledResult<unknown>[]) {
  const reasons: Record<string, number> = {};
  let ok = 0;
  for (const r of results) {
    if (r.status === "fulfilled") ok++;
    else {
      const msg = String((r.reason as Error).message ?? r.reason)
        .trim()
        .split("\n")
        .pop()!
        .slice(0, 110);
      reasons[msg] = (reasons[msg] ?? 0) + 1;
    }
  }
  return { ok, failed: results.length - ok, reasons };
}

function check(label: string, condition: boolean) {
  console.log(`${condition ? "PASS" : "FAIL"}  ${label}`);
}

// Test 1: opposite-direction transfers (deadlock test)
async function testOpposite() {
  console.log(
    "\nTest 1: 50 transfers A->B of (₹1) and 50 transfers(₹2) at the same time",
  );
  const a = await createUser("A", 1_000_0); // ₹10,000 = 1,000,000 paise
  const b = await createUser("B", 1_000_0); // ₹10,000 = 1,000,000 paise

  const jobs: Promise<unknown>[] = [];
  for (let i = 0; i < 50; i++) {
    jobs.push(
      p2ptransferService.moveMoney({
        senderWalletId: a.walletId,
        receiverWalletId: b.walletId,
        amount: rupeesToPaise(1),
      }),
    );
    jobs.push(
      p2ptransferService.moveMoney({
        senderWalletId: b.walletId,
        receiverWalletId: a.walletId,
        amount: rupeesToPaise(2),
      }),
    );
  }
  const summary = summarize(await Promise.allSettled(jobs));
  console.log(summary);

  const balA = await balanceOf(a.walletId);
  const balB = await balanceOf(b.walletId);

  check("all 100 transfers succeeded", summary.ok === 100);
  check(
    `A ended with ₹10,050.00 (got ₹${paiseToRupees(balA)})`,
    balA === rupeesToPaise(10_050),
  );
  check(
    `B ended with ₹9,950.00 (got ₹${paiseToRupees(balB)})`,
    balB === rupeesToPaise(9_950),
  );
}

// Test 2: overspend (check-then-act race)
async function testOverspend() {
  console.log(
    "\nTest 2: 100 parallel transfers of ₹50 from a ₹1,000 wallet (only 20 can succeed)",
  );
  const a = await createUser("A", 1000);
  const b = await createUser("B", 0);

  const jobs = Array.from({ length: 100 }, () =>
    p2ptransferService.moveMoney({
      senderWalletId: a.walletId,
      receiverWalletId: b.walletId,
      amount: rupeesToPaise(50),
    }),
  );
  const summary = summarize(await Promise.allSettled(jobs));
  console.log(summary);

  const balA = await balanceOf(a.walletId);
  const balB = await balanceOf(b.walletId);

  check("exactly 20 succeeded", summary.ok === 20);
  check(`sender balance is ₹0.00 (got ₹${paiseToRupees(balA)})`, balA === 0n);
  check(
    `receiver has ₹1,000.00 (got ₹${paiseToRupees(balB)})`,
    balB === rupeesToPaise(1_000),
  );
}

// Test 3: parallel top-ups (lost update test)
async function testTopUps() {
  console.log("\nTest 3: 100 parallel top-ups of ₹1");
  const a = await createUser("A", 0);
  const jobs = Array.from({ length: 100 }, () =>
    walletService.topUp(a.id, { amount: 1 }),
  );
  const summary = summarize(await Promise.allSettled(jobs));
  console.log(summary);

  check("all 100 top-ups succeeded", summary.ok === 100);
  check(
    "balance is exactly 10,000 paise",
    (await balanceOf(a.walletId)) === 10_000n,
  );
}

//function to check duplicateRequest/click two times with same idempotenctkey
async function testDuplicateRequests() {
  console.log("\nTest 4: the same transfer request (same Idempotency-Key) sent 20 times at once");
  const a = await createUser("A", 1000, "123456");
  const b = await createUser("B", 0);
  const input = { to: b.phone, amount: 50, pin: "123456" };
  const ctx = makeContext(a.id, `test-key-${Date.now()}`, "POST /transfers", {
    to: input.to,
    amount: input.amount,
    note: null,
  });

  const results = await Promise.allSettled(
    Array.from({ length: 20 }, () => p2ptransferService.transfer(a.id, input, ctx)),
  );
  const fulfilled = results.filter(
   (r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof p2ptransferService.transfer>>> =>
    r.status === "fulfilled"
  );
  const transactions = await prisma.transaction.count({
    where: { fromWalletId: a.walletId, type: "TRANSFER" },
  });

  check("all 20 requests received a success response", fulfilled.length === 20);
  check("exactly 1 was executed and 19 were replays", fulfilled.filter((r) => r.value.replayed).length === 19);
  check("only one transaction row exists", transactions === 1);
  check("sender was charged once  ₹950 left ", (await balanceOf(a.walletId)) === 95_0_00n);
}

//script to check to check doubleRefund prevention
async function testDoubleRefund() {
  console.log("\nTest 5: 10 parallel refund attempts (different keys) for the same payment");
  const a = await createUser("A", 100_0, "123456");
  const b = await createUser("B", 0, "654321");
  const paid = await p2ptransferService.moveMoney({
    senderWalletId: a.walletId,
    receiverWalletId: b.walletId,
    amount: rupeesToPaise(300),
  });

  const jobs = Array.from({ length: 10 }, (_, i) => {
    const ctx = makeContext(b.id, `refund-key-${Date.now()}-${i}`, "POST /transactions/:reference/refund", {
      reference: paid.reference,
    });
    return refundService(b.id, paid.reference, "654321", ctx);
  });
  const summary = summarize(await Promise.allSettled(jobs));
  console.log(summary);

  const original = await prisma.transaction.findUniqueOrThrow({ where: { reference: paid.reference } });
  const refundRows = await prisma.transaction.count({ where: { originalTransactionId: original.id } });

  check("exactly 1 refund succeeded", summary.ok === 1);
  check("original is REVERSED", original.status === "REVERSED");
  check("exactly one refund row exists", refundRows === 1);
  check("A has the full 100,000 paise back", (await balanceOf(a.walletId)) === 100_000n);
  check("B has 0 paise", (await balanceOf(b.walletId)) === 0n);
}

async function testParallelPayers() {
  console.log("\nTest 6: 10 customers pay the same payment request at the same time");
  const merchant = await createUser("Merchant", 0, "111111");
  const customers = [];
  for (let i = 0; i < 10; i++) customers.push(await createUser(`Customer${i}`, 500, "123456"));

  const request = await prisma.transaction.create({
    data: {
      reference: newReference(),
      type: "MERCHANT_PAYMENT",
      status: "PENDING",
      amount: rupeesToPaise(250),
      toWalletId: merchant.walletId,
      expiresAt: new Date(Date.now() + 10 * 60_000),
    },
  });

  const results = await Promise.allSettled(
    customers.map((c, i) =>
      paymentService.pay(
        c.id,
        request.reference,
        "123456",
        makeContext(c.id, `pay-key-${Date.now()}-${i}`, "POST /payments/:reference/pay", { reference: request.reference }),
      ),
    ),
  );
  const summary = summarize(results);
  console.log(summary);

  const balances = await Promise.all(customers.map((c) => balanceOf(c.walletId)));
  const entries = await prisma.ledgerEntry.count({ where: { transactionId: request.id } });
  const settled = await prisma.transaction.findUniqueOrThrow({ where: { id: request.id } });

  check("exactly 1 customer paid", summary.ok === 1);
  check("only 1 customer was charged", balances.filter((b) => b < 50_000n).length === 1);
  check("merchant received 25,000 paise exactly once", (await balanceOf(merchant.walletId)) === 25_000n);
  check("exactly 2 ledger entries exist", entries === 2);
  check("request is SUCCESS", settled.status === "SUCCESS");
}

//script to check 50 parallel wrong pin guesses it should pass only 5
async function testPinBruteForce() {
  console.log("\nTest 7: 50 parallel wrong-PIN guesses");
  const a = await createUser("A", 0, "123456");
  const results = await Promise.allSettled(
    Array.from({ length: 50 }, () => verifyUserPin(a.id, "000000")),
  );
  const codes = results.map((r) => (r.status === "rejected" ? (r.reason as AppError).statusCode : 200));
  console.log({ wrongPinAnswers: codes.filter((c) => c === 403).length, locked: codes.filter((c) => c === 429).length });

  const user = await prisma.user.findUniqueOrThrow({ where: { id: a.id } });
  const correct = await Promise.allSettled([verifyUserPin(a.id, "123456")]);

  check("at most 4 guesses got an 'incorrect PIN' answer", codes.filter((c) => c === 403).length <= 4);
  check("the counter stopped at exactly 5", user.failedPinAttempts === 5);
  check("the account is locked", !!user.pinLockedUntil && user.pinLockedUntil > new Date());
  check("the correct PIN is rejected while locked", correct[0].status === "rejected" && (correct[0].reason as AppError).statusCode === 429);
}

//script to check daily limit cap
async function testDailyCap() {
  console.log("\nTest 8: 20 parallel ₹10,000 payments against a ₹1,00,000 daily cap");
  const a = await createUser("A", 15_000_0);
  const b = await createUser("B", 0);
  const jobs = Array.from({ length: 20 }, () =>
    p2ptransferService.moveMoney({ senderWalletId: a.walletId, receiverWalletId: b.walletId, amount: 1_000_000n }),
  );
  const summary = summarize(await Promise.allSettled(jobs));
  console.log(summary);

  check("exactly 10 payments succeeded", summary.ok === 10);
  check("receiver has exactly 10,000,000 paise", (await balanceOf(b.walletId)) === 10_000_000n);
}

async function main() {
  await testOpposite();
  await testOverspend();
  await testTopUps();
  await testDuplicateRequests();
  await testDoubleRefund();
  await testParallelPayers();
  await testPinBruteForce();
  await testDailyCap();
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
