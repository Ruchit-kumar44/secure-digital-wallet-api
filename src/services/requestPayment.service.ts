import { prisma } from "../config/prisma.js";
import { paiseToRupees } from "../utils/amountConversion.js";
import { AppError } from "../utils/appError.js";
import { findReplay, type IdempotencyContext } from "../utils/idempotency.js";
import { withRetry } from "../utils/retry.js";
import { p2ptransferService } from "./p2ptransfer.service.js";
import  verifyUserPin from "./pin.service.js";

const requestInclude = {
  toWallet: {
    select: {
      user: { select: { merchantProfile: { select: { buisnessName: true, code: true } } } },
    },
  },
} as const;

type RequestWithMerchant = {
  toWallet: { user: { merchantProfile: { buisnessName: string; code: string } | null } | null } | null;
};

function merchantOf(request: RequestWithMerchant) {
  const profile = request.toWallet?.user?.merchantProfile;
  return profile ? { name: profile.buisnessName, code: profile.code } : null;
}

async function getRequest(reference: string) {
  const request = await prisma.transaction.findUnique({ where: { reference }, include: requestInclude });
  if (!request || request.type !== "MERCHANT_PAYMENT") throw new AppError(404, "Payment request not found");

  return {
    reference: request.reference,
    status: request.status,
    amount: paiseToRupees(request.amount),
    note: request.note,
    expiresAt: request.expiresAt?.toISOString() ?? null,
    expired: request.status === "PENDING" && !!request.expiresAt && request.expiresAt <= new Date(),
    merchant: merchantOf(request),
  };
}

async function pay(userId: string, reference: string, pin: string, idempotency: IdempotencyContext) {
  const { wallet } = await verifyUserPin(userId, pin);

  const request = await prisma.transaction.findUnique({ where: { reference }, include: requestInclude });
  if (!request || request.type !== "MERCHANT_PAYMENT" || !request.toWalletId) {
    throw new AppError(404, "Payment request not found");
  }
  const merchant = merchantOf(request);

  const replay = await findReplay(idempotency);
  if (replay) return { body: { ...replay, merchant }, replayed: true };

  if (request.status === "SUCCESS" || request.status === "REVERSED") {
    throw new AppError(409, "This payment request has already been paid");
  }
  if (request.status === "FAILED") throw new AppError(409, "This payment request was cancelled or has expired");
  if (request.expiresAt && request.expiresAt <= new Date()) throw new AppError(410, "This payment request has expired");
  if (request.toWalletId === wallet.id) throw new AppError(400, "You cannot pay your own payment request");

  try {
    const result = await withRetry(() =>
      p2ptransferService.moveMoney({
        senderWalletId: wallet.id,
        receiverWalletId: request.toWalletId!,
        amount: request.amount,
        settleTransactionId: request.id,
        idempotency,
      }),
    );
    return { body: { ...result, merchant }, replayed: false };
  } catch (e) {
    const concurrentReplay = await findReplay(idempotency);
    if (concurrentReplay) return { body: { ...concurrentReplay, merchant }, replayed: true };
    throw e;
  }
}

export const paymentService = { getRequest, pay };