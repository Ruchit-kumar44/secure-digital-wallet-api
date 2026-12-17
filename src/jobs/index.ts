import { logger } from "../config/logger.js";
import { runCleanup } from "./cleanup.js";
import { runReconciliation } from "./reconcile.js";


async function safely(name: string, fn: ()=>Promise<void>){
    try{
        await fn();
    } catch(error){
        logger.error({e: error, job: name}, "Background job failed")
    }
}

export  function startJobs(){
    const cleanup = ()=> safely("cleanup", async () => void (await runCleanup()));
    const reconcile = ()=> safely("reconciliation", async()=>{
        const report =  await runReconciliation();
        if(report.ok) logger.info({ info: report.info }, "Reconciliation passed");
        else logger.error({ report }, "RECONCILIATION FAILED");
    } );

    void cleanup();  // 5 * 60_000,  Runs every 5 minutes (300,000 ms)
    const timers = [setInterval(cleanup, 5 * 60_000), setInterval(reconcile, 60 * 60_000)];
    //prevents the timer alone from keeping Node alive if everything else closes
    timers.forEach((t) => t.unref());
    return () => timers.forEach((t) => clearInterval(t));
}