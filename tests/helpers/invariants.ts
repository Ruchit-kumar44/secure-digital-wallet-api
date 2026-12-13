import { expect } from "vitest";
import { prisma } from "../../src/config/prisma";
import { runReconciliation } from "../../src/jobs/reconcile.js";


export async function assertInvariants(){
   const report =  await runReconciliation()
   const failed = report.checks.filter((c)=> !c.passed)
   expect(failed, `reconciliation failed: ${JSON.stringify(failed)}`).toEqual([])
}