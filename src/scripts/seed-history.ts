import { prisma } from "../config/prisma.js";
import { walletService } from "../services/wallet.service.js";
import { p2ptransferService } from "../services/p2ptransfer.service.js";
import { rupeesToPaise } from "../utils/amountConversion.js";

const [senderPhone, receiverPhone, countArg] = process.argv.slice(2);

async function main() {
  if (!senderPhone || !receiverPhone) {
    throw new Error("Usage: npm run seed:history -- <senderPhone> <receiverPhone> [count]");
  }
  const count = Number(countArg ?? 120);

  const sender = await prisma.user.findUniqueOrThrow({ where: { phone: senderPhone }, include: { wallet: true } });
  const receiver = await prisma.user.findUniqueOrThrow({ where: { phone: receiverPhone }, include: { wallet: true } });

  await walletService.topUp(sender.id, { amount: count * 10 });
  for (let i = 1; i <= count; i++) {
    await p2ptransferService.moveMoney({
      senderWalletId: sender.wallet!.id,
      receiverWalletId: receiver.wallet!.id,
      amount: 100n,
      note: `seed payment ${i}`,
    });
  }
  console.log(`Created ${count} transfers`);
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});