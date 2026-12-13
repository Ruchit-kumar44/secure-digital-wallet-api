import { prisma } from "../config/prisma.js";
import { MAX_PIN_ATTEMPTS, PIN_LOCK_MINUTES } from "../utils/amountLimit.js";
import { AppError } from "../utils/appError.js";
import { verifyPassword } from "../utils/password.js";
import { auditBestEffort } from "./auditLog.service.js";

function lockedError(until: Date | null){
  const ms = (until?.getTime() ?? Date.now()) - Date.now();
  const retryAfterInSeconds = Math.max(1, Math.ceil(ms/1000));
  //  const retryAfterMinutes = Math.ceil(retryAfterInSeconds / 60); //always work in seconds—if only 40 seconds remain, rounding to 1 minute is imprecise.
  return new AppError(429, "Too many wrong PIN attempts. Try again later", { retryAfterInSeconds })
}


//centralize pinVerification for max pin attempt applied on all where it is used
export default async function verifyUserPin(userId: string, pin: string){
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { wallet: true } });
  if (!user || !user.wallet) throw new AppError(404, "User not found");
  if (!user.pinHash) throw new AppError(403, "Set a transaction PIN first");
 

  //clear the lock  if the lock has expired
  await prisma.user.updateMany({
    where: { id: userId, pinLockedUntil: { lte: new Date() }},
    data: {failedPinAttempts: 0, pinLockedUntil: null}
  })

  // increase an attempt BEFORE checking the PIN, atomically
  const reserved = await prisma.user.updateMany({
    where: { id: userId, pinLockedUntil: null, failedPinAttempts: { lt: MAX_PIN_ATTEMPTS } },
    data: { failedPinAttempts: { increment: 1 } }
  })
  if (reserved.count === 0) {
    const fresh = await prisma.user.findUnique({ where: { id: userId }, select: { pinLockedUntil: true } });
    throw lockedError(fresh?.pinLockedUntil ?? null);
  }

  //Now check the PIN (slow bcrypt)
  if (await verifyPassword(pin, user.pinHash)) {
    await prisma.user.update({ where: { id: userId }, data: { failedPinAttempts: 0 } });
    return { user, wallet: user.wallet };
  }

  //if after verification pin is wrong 
  const after  = await prisma.user.findUniqueOrThrow({
    where: {id: userId},
    select: {failedPinAttempts: true}
  });
  if(after.failedPinAttempts >= MAX_PIN_ATTEMPTS){
    const until = new Date(Date.now() + PIN_LOCK_MINUTES * 60_000);
    await prisma.user.updateMany({ where: { id: userId, pinLockedUntil: null }, data: { pinLockedUntil: until } });
    await auditBestEffort("PIN_LOCKED", { userId, metadata: { minutes: PIN_LOCK_MINUTES } })
    throw lockedError(until);
  }

  throw new AppError(403, `Incorrect PIN. ${MAX_PIN_ATTEMPTS - after.failedPinAttempts} attempts left`);
}