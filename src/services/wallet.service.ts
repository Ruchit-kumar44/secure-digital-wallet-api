import { prisma } from "../config/prisma.js";
import type { topUpInput } from "../schemas/wallet.schema.js";
import { paiseToRupees, rupeesToPaise } from "../utils/amountConversion.js";
import { MAX_WALLET_BALANCE } from "../utils/amountLimit.js";
import { AppError } from "../utils/appError.js";
import {
  claimKey,
  completeKey,
  findReplay,
  type IdempotencyContext,
} from "../utils/idempotency.js";
import { newReference } from "../utils/referenceId.js";
import { audit } from "./auditLog.service.js";
import { recordFailed } from "./transactionState.js";

export const walletService = {
  async getWallet(userId: string) {
    const wallet = await prisma.wallet.findUnique({
      where: { userId: userId },
    });
    if (!wallet) {
      throw new AppError(404, "Wallet not found");
    }
    return {
      id: wallet.id,
      balance: paiseToRupees(wallet.balance),
      currency: wallet.currency,
    };
  },

  //The idempotency parameter is optional in the service, so scripts like your stress test still work without it
  async topUp(
    userId: string,
    input: topUpInput,
    idempotency?: IdempotencyContext,
  ) {
    //checking idempotencyKey already exist if yes return previous response
    if (idempotency) {
      const replay = await findReplay(idempotency);
      if (replay) return { body: replay, replayed: true };
    }

    //convert amount to bigInt
    const amount = rupeesToPaise(input.amount);

    const wallet = await prisma.wallet.findUnique({
      where: { userId: userId },
    });
    if (!wallet) throw new AppError(404, "Wallet not found");

    //find system wallet to add money(topup) from this to your account
    const system = await prisma.wallet.findFirst({ where: { type: "SYSTEM" } });
    if (!system)
      throw new AppError(500, "System wallet missing, run npm run seed");

    //use transactions for this as we want either full or no transaction happen
    try {
      const body = await prisma.$transaction(async (tx) => {
        //if idempontencyKey does not exist create idempotencyKey using claimKey method from utils
        if (idempotency) await claimKey(tx, idempotency);

        const txn = await tx.transaction.create({
          data: {
            reference: newReference(),
            type: "TOPUP",
            status: "SUCCESS",
            amount,
            fromWalletId: system.id,
            toWalletId: wallet.id,
            note: input.note ?? null, //Converts `undefined` to `null` so Prisma + exactOptionalPropertyTypes dont conflict
          },
        });

        //decrease topup amount from system wallet
        const systemWalletAfter = await tx.wallet.update({
          where: { id: system.id },
          data: { balance: { decrement: amount } },
        });

        //increase amount in wallet in which topup happen
        const userWalletAfter = await tx.wallet.update({
          where: { id: wallet.id },
          data: { balance: { increment: amount } },
        });

        if (userWalletAfter.balance > BigInt(MAX_WALLET_BALANCE)) {
          throw new AppError(422, "Wallet balance limit exceeded");
        }

        // create entry into ledgerentry table
        await tx.ledgerEntry.createMany({
          data: [
            {
              transactionId: txn.id,
              walletId: system.id,
              direction: "DEBIT",
              amount,
              balanceAfter: systemWalletAfter.balance,
            },
            {
              transactionId: txn.id,
              walletId: wallet.id,
              direction: "CREDIT",
              amount,
              balanceAfter: userWalletAfter.balance,
            },
          ],
        });

        //to create entry in auditLog
         await audit(
          "TOPUP_COMPLETED",
          { userId, entityType: "Transaction", entityId: txn.id, metadata: { reference: txn.reference, amount: amount.toString() } },
          tx,
        );

        const result = {
          reference: txn.reference,
          type: txn.type,
          status: txn.status,
          amount: paiseToRupees(amount),
          balance: paiseToRupees(userWalletAfter.balance),
          createdAt: txn.createdAt.toISOString(), //we are using ISOString as resposnebody in completeKey method holds data in json and json could not hold date objects
        };

        //just b4 commit/in last of transaction after all queries insert responseBody to idempotencykey so if transactio fail it rollback to savepoint b4 inserting response to idempotencyKey;
        if (idempotency) await completeKey(tx, idempotency, result);
        return result; //return result result for response;
      });
      return { body, replayed: false }; //return transaction
    } catch (e) {
      if (idempotency) {
        const replay = await findReplay(idempotency);
        if (replay) return { body: replay, replayed: true };
      }
      if (e instanceof AppError && e.statusCode === 422) {
        await recordFailed({
          type: "TOPUP",
          amount: amount,
          fromWalletId: system.id,
          toWalletId: wallet.id,
          note: input.note ?? null,
          reason: e.message,
        });
      }
      throw e;
    }
  },
};

//We wrap prisma.$transaction in a try / catch block specifically to catch the concurrent duplicate race condition—when two identical requests bypass the initial findReplay check at the exact same millisecond, the second request fails inside claimKey(tx, idempotency) with a unique constraint error, and the catch block rescues it by re-reading and returning the first request's saved receipt instead of crashing with a 500 error.
