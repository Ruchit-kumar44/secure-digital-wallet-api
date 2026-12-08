import { prisma } from "../config/prisma.js";
import { AppError } from "../utils/appError.js";
import { verifyPassword } from "../utils/password.js";



//centralize pinVerification for max pin attempt applied on all where it is used
export default async function verifyUserPin(userId: string, pin: string){
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { wallet: true } });
  if (!user || !user.wallet) throw new AppError(404, "User not found");
  if (!user.pinHash) throw new AppError(403, "Set a transaction PIN first");
  if (!(await verifyPassword(pin, user.pinHash))) throw new AppError(403, "Incorrect PIN");

  return { user, wallet: user.wallet };
}