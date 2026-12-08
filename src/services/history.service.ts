import { prisma } from "../config/prisma.js";
import { AppError } from "../utils/appError.js";
import { decodeCursor, encodeCursor } from "../utils/cursorPagination.js";
import type { HistoryQuery } from "../schemas/history.schema.js";
import { paiseToRupees } from "../utils/amountConversion.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const include = {
  fromWallet: { select: { user: { select: { name: true, upiId: true } } } },
  toWallet: { select: { user: { select: { name: true, upiId: true } } } },
  originalTransaction: { select: { reference: true } },
} as const;

type Party = { user: { name: string; upiId: string } | null } | null;

type TxnRow = {
  reference: string;
  type: string;
  status: string;
  amount: bigint;
  toWalletId: string | null;
  note: string | null;
  failureReason: string | null;
  createdAt: Date;
  fromWallet: Party;
  toWallet: Party;
  originalTransaction: { reference: string } | null;
  expiresAt: Date | null;
};

async function WalletIdOf(userId: string){
  const wallet  = await prisma.wallet.findUnique({where: {userId}, select:{id: true}})
  if (!wallet) throw new AppError(404, "Wallet not found");
  return wallet.id
};


function involves(walletId: string) {
  return {
    OR: [
      { fromWalletId: walletId },
      {
        toWalletId: walletId,
        OR: [{ status: { not: "FAILED" as const } }, { type: "TOPUP" as const },  { fromWalletId: null },],
      },
    ],
  };
}

function toItem(t: TxnRow, me: string) {
  const incoming = t.toWalletId === me;
  const other = incoming ? t.fromWallet : t.toWallet;
  return {
    reference: t.reference,
    type: t.type,
    status: t.status,
    direction: incoming ? "IN" : "OUT",
    amount: paiseToRupees(t.amount),
    counterparty: other?.user ? { name: other.user.name, upiId: other.user.upiId } : null,
    note: t.note,
    failureReason: t.status === "FAILED" ? t.failureReason : null,
    originalReference: t.originalTransaction?.reference ?? null,
    createdAt: t.createdAt.toISOString(),
    expiresAt: t.expiresAt?.toISOString() ?? null
  };
}

async function list(userId: string, q: HistoryQuery){
    const walletId = await WalletIdOf(userId);

    const cursorId = q.cursor ? decodeCursor(q.cursor) : null;
    if (cursorId && !UUID.test(cursorId)) throw new AppError(400, "Invalid cursor");

  const rows = await prisma.transaction.findMany({
    where: {
      ...involves(walletId),
      ...(q.type !== undefined && { type: q.type }),
      ...(q.status !== undefined && { status: q.status }),
      ...((q.from !== undefined || q.to !== undefined) && {
        createdAt: {
          ...(q.from !== undefined && { gte: q.from }),
          ...(q.to !== undefined && { lt: q.to }),
        },
      }),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: q.limit + 1,
    ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
    include,
  });


  const hasMore = rows.length > q.limit;
  const page = hasMore ? rows.slice(0, q.limit) : rows;

  const last = page[page.length - 1];
  return {
    items: page.map((t) => toItem(t, walletId)),
    nextCursor: hasMore && last ? encodeCursor(last.id) : null,
  };
}

async function getOne(userId: string, reference: string) {
  const walletId = await WalletIdOf(userId);
  const txn = await prisma.transaction.findFirst({
    where: { reference, ...involves(walletId) },
    include,
  });
  if (!txn) throw new AppError(404, "Transaction not found");
  return toItem(txn, walletId);
}

export const historyService = { list, getOne };