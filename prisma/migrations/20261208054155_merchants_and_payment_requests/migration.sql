-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "expiresAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MerchantProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "buisnessName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MerchantProfile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MerchantProfile_userId_key" ON "MerchantProfile"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "MerchantProfile_code_key" ON "MerchantProfile"("code");

-- CreateIndex
CREATE INDEX "Transaction_status_expiresAt_idx" ON "Transaction"("status", "expiresAt");

-- AddForeignKey
ALTER TABLE "MerchantProfile" ADD CONSTRAINT "MerchantProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- constraints for status pending has expiry date 
ALTER TABLE "Transaction" ADD CONSTRAINT pending_has_expiry
  CHECK ("status" <> 'PENDING' OR "expiresAt" IS NOT NULL);

--success transaction should have fromwalledId and toWalletId
ALTER TABLE "Transaction" ADD CONSTRAINT success_has_both_wallets
  CHECK ("status" <> 'SUCCESS' OR ("fromWalletId" IS NOT NULL AND "toWalletId" IS NOT NULL));
