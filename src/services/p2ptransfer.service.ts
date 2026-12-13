import { prisma } from "../config/prisma.js";
import type { TransferInput } from "../schemas/transfer.schema.js";
import { paiseToRupees, rupeesToPaise } from "../utils/amountConversion.js";
import { MAX_WALLET_BALANCE } from "../utils/amountLimit.js";
import { AppError } from "../utils/appError.js";
import { claimKey, completeKey, findReplay, type IdempotencyContext } from "../utils/idempotency.js";
import { newReference } from "../utils/referenceId.js";
import { currentActor } from "../utils/requestContext.js";
import { withRetry } from "../utils/retry.js";
import { audit } from "./auditLog.service.js";
import verifyUserPin from "./pin.service.js";
import { enforcedSendRules } from "./rules.service.js";
import { recordFailed } from "./transactionState.js";

//lets transitionStatus accept either the normal client or the transaction client tx. That is how they run inside a transaction.
type TxClient = Pick<typeof prisma, "transaction">; 

type MoveMoneyParams = {
  senderWalletId: string;
  receiverWalletId: string;
  amount: bigint;
  note?: string | null;
  type?: "TRANSFER" | "REFUND";                                          
  originalTransactionId?: string;                                         
  afterLock?: (tx: TxClient) => Promise<void>; 
  idempotency?: IdempotencyContext;  //we are making this optional as to test our scripts 
  settleTransactionId?: string;
};

//we separate this to test concurrency stress using scripts
async function moveMoney(p: MoveMoneyParams) {
  if (p.senderWalletId === p.receiverWalletId) {
    throw new AppError(400, "sender and receiver wallet must be different");
  }

  //to return userId ip from asynclocalStorage for audit method
  const actor = currentActor(); 

  //to write the type on settletransactionid condition
  const kind = p.settleTransactionId ? "MERCHANT_PAYMENT" : (p.type ?? "TRANSFER");

  // 3.transatios helps in either full or rollback query
  return prisma.$transaction(
    async (tx) => {

      //use claim to generate idempotencyKey in transaction this should be first b4 locking wallet
      if(p.idempotency) await claimKey(tx, p.idempotency);

      //prevent deadlock by locking wallet in ascending order
      const [first, second] = [p.senderWalletId, p.receiverWalletId].sort();
      await tx.$queryRaw`SELECT id FROM "Wallet" WHERE id = ${first} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "Wallet" WHERE id = ${second} FOR UPDATE`;

      //it is for if the transaction is for refund and this hapenning after wallet are locked idempotency checked
      if (p.afterLock) await p.afterLock(tx);  
      
      //this check daily spent limit and first time recicver amount limit
      await enforcedSendRules(tx, {
        kind: kind,
        senderWalletId: p.senderWalletId,
        receiverWalletId: p.receiverWalletId,
        amount: p.amount,
      });

      //to settle pending transactio to success
      if (p.settleTransactionId) {
        const claimed = await tx.transaction.updateMany({
          where: {
            id: p.settleTransactionId,
            status: "PENDING",
            type: "MERCHANT_PAYMENT",
            toWalletId: p.receiverWalletId,
            amount: p.amount,
            expiresAt: { gt: new Date() },
          },
          data: { status: "SUCCESS", fromWalletId: p.senderWalletId },
        });
        if (claimed.count === 0) throw new AppError(409, "This payment request is no longer payable");
      }

      const debited = await tx.wallet.updateMany({
        where: { id: p.senderWalletId, balance: { gte: p.amount } },
        data: { balance: { decrement: p.amount } },
      });
      //updateMany return count how many time executed if balance < amount count = 0
      if (debited.count === 0) throw new AppError(422, "Insufficient balance");

      //findUniqueAndThrow Fetch the updated row inside `current transaction tx` so we have `senderAfter.balance` for LedgerEntry
      const senderAfter = await tx.wallet.findUniqueOrThrow({
        where: { id: p.senderWalletId },
      });

      const receiverAfter = await tx.wallet.update({
        where: { id: p.receiverWalletId },
        data: { balance: { increment: p.amount } },
      });
      //check total balance
      if (receiverAfter.balance > BigInt(MAX_WALLET_BALANCE)) {
        throw new AppError(422, "Recipient cannot receive this amount");
      }

      //create transaction record
      const txn = p.settleTransactionId
        ? await tx.transaction.findUniqueOrThrow({ where: { id: p.settleTransactionId } })
        : await tx.transaction.create({
        data: {
          reference: newReference(),
          type: p.type ?? "TRANSFER",
          status: "SUCCESS",
          amount: p.amount,
          fromWalletId: p.senderWalletId,
          toWalletId: p.receiverWalletId,
          note: p.note ?? null, //Converts `undefined` to `null` so Prisma + exactOptionalPropertyTypes dont conflict
          originalTransactionId: p.originalTransactionId ?? null, // same as note problem so make null    
        },
      });

      //create record in ledgerentry debit and credit
      await tx.ledgerEntry.createMany({
        data: [
          {
            transactionId: txn.id,
            walletId: p.senderWalletId,
            direction: "DEBIT",
            amount: p.amount,
            balanceAfter: senderAfter.balance,
          },
          {
            transactionId: txn.id,
            walletId: p.receiverWalletId,
            direction: "CREDIT",
            amount: p.amount,
            balanceAfter: receiverAfter.balance,
          },
        ],
      });

     //for auditLog entry 
      const auditActions = {
        TRANSFER: "TRANSFER_COMPLETED",
        REFUND: "REFUND_COMPLETED",
        MERCHANT_PAYMENT: "MERCHANT_PAYMENT_COMPLETED",
      } as const;
      await audit(
        auditActions[kind],
        {
          ...actor,
          entityType: "Transaction",
          entityId: txn.id,
          metadata: {
            reference: txn.reference,
            amount: p.amount.toString(),
            fromWalletId: p.senderWalletId,
            toWalletId: p.receiverWalletId,
          },
        },
        tx,
      );

      const result =  {
        reference: txn.reference,
        type: txn.type,
        status: txn.status,
        amount: paiseToRupees(p.amount),
        balance: paiseToRupees(senderAfter.balance),
        createdAt: txn.createdAt.toISOString(), //we are using ISOString as resposnebody in completeKey method holds data in json and json could not hold date objects
      };

      if (p.idempotency) await completeKey(tx, p.idempotency, result);
      return result;
    },
    { maxWait: 10_000, timeout: 15_000 },
  );
  //{ maxWait, timeout }: Prisma interactive transactions give up after 2 seconds waiting for a free connection and 5 seconds of running time by default. Under 100 parallel transfers, some wait in line, so we allow 10 and 15 seconds. These are test-friendly values, not performance targets.
}

async function transfer(
  senderId: string,
  input: TransferInput,
  idempotency: IdempotencyContext,
) {
  //rupees to paise conversion
  const amount = rupeesToPaise(input.amount);

  // 1. Sender checks, done BEFORE any transaction
  //using VerifyUserPin method to verify user and pin 
 const { user: sender, wallet: senderWallet } = await verifyUserPin(senderId, input.pin);

  //find reciever by upi id or phone number
  const receiver = await prisma.user.findUnique({
    where: input.to.includes("@")
      ? { upiId: input.to.toLowerCase() }
      : { phone: input.to },
    include: { wallet: true },
  });
  if (!receiver || !receiver.wallet)
    throw new AppError(404, "Recipient not found");
  if (receiver.id === sender.id)
    throw new AppError(400, "You cannot send money to yourself");

  const to = { name: receiver.name, upiId: receiver.upiId };

  //check sameKey
  const replay = await findReplay(idempotency);
  //if replay then return response of idempotencyKey without doing transaction
  if (replay) return { body: { ...replay, to }, replayed: true };

  try {
    const result = await withRetry(() =>
      moveMoney({
        senderWalletId: sender.wallet!.id,
        receiverWalletId: receiver.wallet!.id,
        amount: amount,
        note: input.note ?? null,
        idempotency,
      }),
    );
    return { body: { ...result, to } };
  } catch (e) {
    const concurrentReplay = await findReplay(idempotency);
    if (concurrentReplay){
      return { body: { ...concurrentReplay, to }, replayed: true };
    }
    //record transaction as failed if it has statuscode 422
    if (e instanceof AppError && e.statusCode === 422) {
      await recordFailed({
        type: "TRANSFER",
        amount: amount,
        fromWalletId: sender.wallet!.id,
        toWalletId: receiver.wallet.id,
        note: input.note ?? null,
        reason: e.message,
      });
    }
    throw e;
  }
}

export const p2ptransferService = { transfer, moveMoney };
