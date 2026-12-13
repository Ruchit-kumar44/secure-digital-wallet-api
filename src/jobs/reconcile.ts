import { prisma } from "../config/prisma.js";


export type CheckResult = { 
    name: string; 
    passed: boolean; 
    violations: number; 
    sample: unknown[]
};

const fromRows = (name: string, rows: unknown[]): CheckResult =>{
   return({
    name,
    passed: rows.length === 0,
    violations: rows.length,
    sample: rows.slice(0, 10)
   })
}

export async function runReconciliation(){
    const [total, unbalanced, badCounts, drifted, stale] = await Promise.all([
        //Adds up the balance of every wallet in the database (including your system/bank funding wallet
        prisma.$queryRaw<{total: string}[]>`
         SELECT COALESCE(SUM(balance), 0)::text AS total FROM "Wallet"`,
        
        //Groups all ledger entries by transactionId and verifies that CREDIT (+amount) and DEBIT (-amount) cancel out to 0
        prisma.$queryRaw<unknown[]>`
         SELECT "transactionId" FROM "LedgerEntry"
         GROUP BY "transactionId"
         HAVING SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END) <> 0
         LIMIT 20`,

        //Ensures the number of ledger rows matches the transaction's status.
        prisma.$queryRaw<unknown[]>`
          SELECT t.reference FROM "Transaction" t
          LEFT JOIN "LedgerEntry" l ON l."transactionId" = t.id
          GROUP BY t.id
          HAVING (t.status IN ('SUCCESS', 'REVERSED') AND COUNT(l.id) <> 2)
          OR (t.status IN ('FAILED', 'PENDING') AND COUNT(l.id) <> 0)
          LIMIT 20`,
        
        //Replays every user's entire LedgerEntry history from day one and sum them then compares that sum against w.balance
        prisma.$queryRaw<unknown[]>`
          SELECT w.id FROM "Wallet" w
          LEFT JOIN "LedgerEntry" l ON l."walletId" = w.id
          GROUP BY w.id
          HAVING w.balance <> COALESCE(SUM(CASE WHEN l.direction = 'CREDIT' THEN l.amount ELSE -l.amount END), 0)
          LIMIT 20`,

        //Counts how many PENDING merchant payment requests expired more than 10 minutes ago and haven't been cleaned up yet
        prisma.$queryRaw<{ count: number }[]>`
          SELECT COUNT(*)::int AS count FROM "Transaction"
          WHERE status = 'PENDING' AND "expiresAt" < now() - interval '10 minutes'`,
    ]);

    const sumOk = total[0]?.total === "0";
    const checks: CheckResult[] = [
     {
      name: "all wallet balances sum to zero",
      passed: sumOk,
      violations: sumOk ? 0 : 1,
      sample: sumOk ? [] : [{ total: total[0]?.total }]
     },

     fromRows("every transaction's ledger entries balance", unbalanced),
     fromRows("entry counts match transaction status", badCounts),
     fromRows("each wallet balance equals the sum of its entries", drifted),

    ]

    return {
    ranAt: new Date().toISOString(),
    ok: checks.every((c) => c.passed),
    checks,
    info: { stalePendingRequests: stale[0]?.count },
  };
}

