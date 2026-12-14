-- This is an empty migration.

INSERT INTO "Wallet" ("id", "type", "balance", "currency", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, 'SYSTEM'::"WalletType", 0, 'INR', now(), now()
WHERE NOT EXISTS (SELECT 1 FROM "Wallet" WHERE "type" = 'SYSTEM');