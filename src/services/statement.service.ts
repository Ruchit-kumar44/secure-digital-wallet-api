import { prisma } from "../config/prisma.js";
import type { StatementQuery } from "../schemas/history.schema.js";
import { paiseToRupees } from "../utils/amountConversion.js";
import { AppError } from "../utils/appError.js";
import { decodeCursor, encodeCursor } from "../utils/cursorPagination.js";
import { monthRangeIST } from "../utils/dates.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Group = { direction: string; _sum: { amount: bigint | null } };
const sumOf = (groups: Group[], direction: string) =>
  groups.find((g) => g.direction === direction)?._sum.amount ?? 0n;

async function statement(userId: string, q: StatementQuery) {
  const wallet = await prisma.wallet.findUnique({
    where: { userId },
    select: { id: true, currency: true },
  });
  if (!wallet) throw new AppError(404, "Wallet not found");

  const cursorId = q.cursor ? decodeCursor(q.cursor) : null;
  if (cursorId && !UUID.test(cursorId)) throw new AppError(400, "Invalid cursor");

  const { start, end } = monthRangeIST(q.month);
  const inMonth = { walletId: wallet.id, createdAt: { gte: start, lt: end } };

  const [before, within, rows] = await Promise.all([
    prisma.ledgerEntry.groupBy({
      by: ["direction"],
      where: { walletId: wallet.id, createdAt: { lt: start } },
      _sum: { amount: true },
    }),
    prisma.ledgerEntry.groupBy({
      by: ["direction"],
      where: inMonth,
      _sum: { amount: true },
    }),
    prisma.ledgerEntry.findMany({
      where: inMonth,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: q.limit + 1,
      ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      include: {
        transaction: {
          select: {
            reference: true,
            type: true,
            note: true,
            toWalletId: true,
            fromWallet: { select: { user: { select: { name: true, upiId: true } } } },
            toWallet: { select: { user: { select: { name: true, upiId: true } } } },
          },
        },
      },
    }),
  ]);

  const opening = sumOf(before, "CREDIT") - sumOf(before, "DEBIT");
  const credits = sumOf(within, "CREDIT");
  const debits = sumOf(within, "DEBIT");

  const hasMore = rows.length > q.limit;
  const page = hasMore ? rows.slice(0, q.limit) : rows;
  const last = page[page.length - 1];

  return {
    month: q.month,
    currency: wallet.currency,
    openingBalance: paiseToRupees(opening),
    totalCredits: paiseToRupees(credits),
    totalDebits: paiseToRupees(debits),
    closingBalance: paiseToRupees(opening + credits - debits),
    entries: page.map((e) => {
      const incoming = e.transaction.toWalletId === wallet.id;
      const other = incoming ? e.transaction.fromWallet : e.transaction.toWallet;
      return {
        reference: e.transaction.reference,
        type: e.transaction.type,
        direction: e.direction,
        amount: paiseToRupees(e.amount),
        counterparty: other?.user ? { name: other.user.name, upiId: other.user.upiId } : null,
        note: e.transaction.note,
        createdAt: e.createdAt.toISOString(),
      };
    }),
    nextCursor: hasMore && last ? encodeCursor(last.id) : null,
  };
}

export const statementService = { statement };
