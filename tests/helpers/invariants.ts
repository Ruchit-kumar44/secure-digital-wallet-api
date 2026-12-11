import { expect } from "vitest";
import { prisma } from "../../src/config/prisma";


//this is used to check commands like we used to check neither extra money is created after calcuclation sum  = 0
export async function assertInvariants(){
    const total = await prisma.$queryRaw<{total: string}[]>`
    SELECT COALESCE(SUM(balance), 0)::text AS total FROM "Wallet"`;
    expect(total[0].total, "all wallet balances must sum to 0").toBe("0");

    const unbalanced = await prisma.$queryRaw<{ transactionId: string }[]>`
     SELECT "transactionId" FROM "LedgerEntry"
     GROUP BY "transactionId"
     HAVING SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END) <> 0`;
    expect(unbalanced, "every transaction must balance").toEqual([]);

    const badEntryCounts = await prisma.$queryRaw<{ reference: string }[]>`
       SELECT t.reference FROM "Transaction" t
       LEFT JOIN "LedgerEntry" l ON l."transactionId" = t.id
       GROUP BY t.id
       HAVING (t.status IN ('SUCCESS', 'REVERSED') AND COUNT(l.id) <> 2)
       OR (t.status IN ('FAILED', 'PENDING') AND COUNT(l.id) <> 0)`;
    expect(badEntryCounts, "entry counts must match transaction status").toEqual([]);
   
    const drifted = await prisma.$queryRaw<{ id: string }[]>`
       SELECT w.id FROM "Wallet" w
       LEFT JOIN "LedgerEntry" l ON l."walletId" = w.id
       GROUP BY w.id
       HAVING w.balance <> COALESCE(SUM(CASE WHEN l.direction = 'CREDIT' THEN l.amount ELSE -l.amount END), 0)`;
    expect(drifted, "each balance must equal the sum of its ledger entries").toEqual([]);
}