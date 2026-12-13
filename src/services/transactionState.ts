import { logger } from "../config/logger.js";
import { prisma } from "../config/prisma.js";
import { newReference } from "../utils/referenceId.js";

type Status = "PENDING" | "SUCCESS" | "FAILED" | "REVERSED";
type TxClient = Pick<typeof prisma, "transaction">;

const ALLOWED: Record<Status, Status[]> = {
  PENDING: ["SUCCESS", "FAILED"],
  SUCCESS: ["REVERSED"],
  FAILED: [],
  REVERSED: [],
};

export function canTransition(from: Status, to: Status) {
  return ALLOWED[from].includes(to);
}

export async function transitionStatus(
  db: TxClient,
  id: string,
  from: Status,
  to: Status,
  extra?: { failureReason?: string },
) {
  if (!canTransition(from, to))
    throw new Error(`Illegal transition ${from} -> ${to}`);

  const result = await db.transaction.updateMany({
    where: { id, status: from },
    data: { status: to, ...extra },
  });

  return result.count === 1;
}

export async function recordFailed(d: {
  type: "TRANSFER" | "TOPUP";
  amount: bigint;
  fromWalletId: string;
  toWalletId: string;
  note?: string | null;
  reason: string;
}) {
  try {
    await prisma.transaction.create({
      data: {
        reference: newReference(),
        type: d.type,
        status: "FAILED",
        amount: d.amount,
        fromWalletId: d.fromWalletId,
        toWalletId: d.toWalletId,
        note: d.note ?? null, ///`undefined` -> `null` for Prisma
        failureReason: d.reason,
      },
    });
  } catch (e) {
    logger.error({err: e}, "Could not record failed transaction");
  }
}
