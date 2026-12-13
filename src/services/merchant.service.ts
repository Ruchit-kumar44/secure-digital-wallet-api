import { randomBytes } from "node:crypto";
import { prisma } from "../config/prisma.js";
import type {
  CreatePaymentRequestInput,
  RegisterMerchantInput,
} from "../schemas/merchant.schema.js";
import { AppError } from "../utils/appError.js";
import { paiseToRupees, rupeesToPaise } from "../utils/amountConversion.js";
import {
  claimKey,
  completeKey,
  findReplay,
  type IdempotencyContext,
} from "../utils/idempotency.js";
import { newReference } from "../utils/referenceId.js";
import { transitionStatus } from "./transactionState.js";
import { auditBestEffort } from "./auditLog.service.js";

async function register(userId: string, input: RegisterMerchantInput) {
  const code = `MRCH${randomBytes(3).toString("hex").toUpperCase()}`;
  try {
    const merchantProfile = await prisma.merchantProfile.create({
      data: { userId, buisnessName: input.businessName, code },
    });
    await auditBestEffort("MERCHANT_REGISTERED", { userId })
    return {
      buisnessName: merchantProfile.buisnessName,
      code: merchantProfile.code,
    };
  } catch (e) {
    if ((e as { code?: string }).code === "P2002")
      throw new AppError(409, "Merchant profile already exists");
    throw e;
  }
}

async function requireMerchant(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { wallet: true, merchantProfile: true },
  });
  if (!user || !user.wallet) throw new AppError(404, "User not found");
  if (!user.merchantProfile)
    throw new AppError(403, "Only merchants can do this");
  return { wallet: user.wallet, profile: user.merchantProfile };
}

async function getProfile(userId: string) {
  const { wallet, profile } = await requireMerchant(userId);
  return {
    businessName: profile.buisnessName,
    code: profile.code,
    balance: paiseToRupees(wallet.balance),
  };
}

async function createPaymentRequest(
  userId: string,
  input: CreatePaymentRequestInput,
  idempotency: IdempotencyContext,
) {
  const { wallet, profile } = await requireMerchant(userId);

  const replay = await findReplay(idempotency);
  if (replay) return { body: replay, replayed: true };

  try {
    const body = await prisma.$transaction(async (tx) => {
      await claimKey(tx, idempotency);

      const txn = await tx.transaction.create({
        data: {
          reference: newReference(),
          type: "MERCHANT_PAYMENT",
          status: "PENDING",
          amount: rupeesToPaise(input.amount),
          toWalletId: wallet.id,
          note: input.note ?? null,
          expiresAt: new Date(Date.now() + input.expiresInMinutes * 60_000),
        },
      });

      const result = {
        reference: txn.reference,
        type: txn.type,
        status: txn.status,
        amount: paiseToRupees(txn.amount),
        note: txn.note,
        expiresAt: txn.expiresAt!.toISOString(),
        merchant: { name: profile.buisnessName, code: profile.code },
      };
      await completeKey(tx, idempotency, result);
      return result;
    });
    return { body, replayed: false };
  } catch (e) {
    const concurrentReplay = await findReplay(idempotency);
    if (concurrentReplay) return { body: concurrentReplay, replayed: true };
    throw e;
  }
}

async function cancelPaymentRequest(userId: string, reference: string) {
  const { wallet } = await requireMerchant(userId);

  const request = await prisma.transaction.findUnique({ where: { reference } });
  if (!request || request.type !== "MERCHANT_PAYMENT" || request.toWalletId !== wallet.id) {
    throw new AppError(404, "Payment request not found");
  }

  const ok = await transitionStatus(prisma, request.id, "PENDING", "FAILED", {
    failureReason: "Cancelled by merchant",
  });
  if (!ok) throw new AppError(409, "Only pending payment requests can be cancelled");

  await auditBestEffort("PAYMENT_REQUEST_CANCELLED", { userId, entityType: "Transaction", entityId: request.id })
  return { reference, status: "FAILED", failureReason: "Cancelled by merchant" };
}

export const merchantService = { register, getProfile, createPaymentRequest, cancelPaymentRequest };
