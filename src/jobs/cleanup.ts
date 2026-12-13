import { logger } from "../config/logger.js";
import { prisma } from "../config/prisma.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function runCleanup(){
   const now = new Date();

    // PENDING -> FAILED is an allowed transition in the state machine
  const expired = await prisma.transaction.updateMany({
    where: { type: "MERCHANT_PAYMENT", status: "PENDING", expiresAt: { lte: now } },
    data: { status: "FAILED", failureReason: "Payment request expired" },
  });

  const keys = await prisma.idempotencyKey.deleteMany({where: {expiresAt: { lt: now }}});

  const tokens = await prisma.refreshToken.deleteMany({
    where: { expiresAt: { lt: new Date(now.getTime() - 7 * DAY_MS) } },
  });

  const result = {
    expiredRequests: expired.count,
    deletedIdempotencyKeys: keys.count,
    deletedRefreshTokens: tokens.count,
  };

  logger.info(result, "Cleanup finished");
  return result;

}