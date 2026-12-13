import { prisma } from "../config/prisma.js";
import { runReconciliation } from "../jobs/reconcile.js";

async function main(){
 const report = await runReconciliation();
 console.log(JSON.stringify(report, null, 2));
 await prisma.$disconnect();
 process.exit(report.ok ? 0 : 1);
}

main();