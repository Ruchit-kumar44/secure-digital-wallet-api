import { userInfo } from "node:os";
import { prisma } from "../config/prisma.js";
import { findReplay, type IdempotencyContext } from "../utils/idempotency.js";
import { AppError } from "../utils/appError.js";
import { verifyPassword } from "../utils/password.js";
import { transitionStatus } from "./transactionState.js";
import { p2ptransferService } from "./p2ptransfer.service.js";
import { withRetry } from "../utils/retry.js";


export async function refundService(userId: string, reference: string, pin: string, idempotency: IdempotencyContext ){
  const user = await prisma.user.findUnique({where: {id: userId}, include: {wallet: true}});
  if (!user || !user.wallet) throw new AppError(404, "User not found");
  if (!user.pinHash) throw new AppError(403, "Set a transaction PIN first");
  //here verifyPassword method is used to verify Pin 
  if (!(await verifyPassword(pin, user.pinHash))) throw new AppError(403, "Incorrect PIN");

  // method to return result with referecne and body
  const withRef = (body: Record<string, unknown>) => ({ ...body, originalReference: reference });
  
  // to stop double refund using idempodent;
  const replay = await findReplay(idempotency);
  if (replay) return { body: withRef(replay), replayed: true };

  //find orginal transaction using reference;
  const orginalTxn = await prisma.transaction.findUnique({where: {reference}})

  //handle 
  if (!orginalTxn || orginalTxn.toWalletId !== user.wallet.id) throw new AppError(404, "Transaction not found");
  if (orginalTxn.type !== "TRANSFER" && orginalTxn.type !== "MERCHANT_PAYMENT") {
    throw new AppError(422, "This transaction cannot be refunded");
  }
  if (orginalTxn.status === "REVERSED") throw new AppError(409, "This transaction was already refunded");
  if (orginalTxn.status !== "SUCCESS" || !orginalTxn.fromWalletId) {
    throw new AppError(422, "This transaction cannot be refunded");
  }

  try {
    const result = await withRetry(() =>
      p2ptransferService.moveMoney({
        senderWalletId: orginalTxn.toWalletId!, //during refund reciever become sender 
        receiverWalletId: orginalTxn.fromWalletId!,// sender become reciever 
        amount: orginalTxn.amount,
        type: "REFUND",
        originalTransactionId: orginalTxn.id,
        note: `Refund for ${orginalTxn.reference}`,
        afterLock: async (tx) => { //to change success status to reversed
          const ok = await transitionStatus(tx, orginalTxn.id, "SUCCESS", "REVERSED");
          if (!ok) throw new AppError(409, "This transaction was already refunded");
        },
        idempotency,
      }),
    );
    return { body: withRef(result), replayed: false };
  } catch (e) {
    const concurrentReplay = await findReplay(idempotency);
    if (concurrentReplay) return { body: withRef(concurrentReplay), replayed: true };
    throw e;
  }
}