import { prisma } from "../config/prisma.js";
import { rupeesToPaise } from "../utils/amountConversion.js";
import { DAILY_SEND_LIMIT_PAISE, NEW_PAYEE_LIMIT_PAISE } from "../utils/amountLimit.js";
import { AppError } from "../utils/appError.js";

type DB = Pick<typeof prisma, "ledgerEntry" | "transaction">;

export async function enforcedSendRules(
  DB: DB,
  p: {
    kind: string;
    senderWalletId: string;
    receiverWalletId: string;
    amount: bigint;
  },
) {
  if (p.kind === "REFUND") return;
//   const amount = rupeesToPaise(p.amount);

  // Rule 1 rolling 24-hour sending cap, measured from the ledger
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const spent = await prisma.ledgerEntry.aggregate({
    _sum: { amount: true },
    where: {
      walletId: p.senderWalletId,
      direction: "DEBIT",
      createdAt: { gte: since },
      transaction: {
        type: { in: ["TRANSFER", "MERCHANT_PAYMENT"] },
        status: "SUCCESS",
      },
    },
  });
  if ((spent._sum.amount ?? 0n) + p.amount > DAILY_SEND_LIMIT_PAISE) {
    throw new AppError(422, "Daily sending limit exceeded");
  }

  // Rule 2: large payments to a recipient you have never paid before
  if (p.kind === "TRANSFER" && p.amount > NEW_PAYEE_LIMIT_PAISE) {
    const earlier = await prisma.transaction.count({
      where: {
        fromWalletId: p.senderWalletId,
        toWalletId: p.receiverWalletId,
        type: "TRANSFER",
        status: { in: ["SUCCESS", "REVERSED"] },
      },
    });
    if(earlier === 0){
        throw new AppError(422, "Payments above ₹10,000 to a new recipient are not allowed");
    }
  }
}
