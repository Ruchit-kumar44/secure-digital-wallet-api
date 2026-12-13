import {prisma} from "../../src/config/prisma"

export async function resetDb(){
    await prisma.$executeRawUnsafe(
        `TRUNCATE TABLE "AuditLog", "LedgerEntry","Transaction","IdempotencyKey","RefreshToken","MerchantProfile","Wallet","User" RESTART IDENTITY CASCADE`
    );
    //create system wallet then 
    await prisma.wallet.create({ data: { type: "SYSTEM" } });
}