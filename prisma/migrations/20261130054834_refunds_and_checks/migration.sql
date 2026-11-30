/*
  Warnings:

  - A unique constraint covering the columns `[originalTransactionId]` on the table `Transaction` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "Transaction_originalTransactionId_key" ON "Transaction"("originalTransactionId");

/* add contraint */
ALTER TABLE "Transaction" ADD CONSTRAINT failed_has_reason
  CHECK ("status" <> 'FAILED' OR "failureReason" IS NOT NULL);
ALTER TABLE "Transaction" ADD CONSTRAINT refund_has_original
  CHECK ("type" <> 'REFUND' OR "originalTransactionId" IS NOT NULL);
