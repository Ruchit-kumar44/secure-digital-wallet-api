import { logger } from "../config/logger.js";
import { prisma } from "../config/prisma.js";
import { currentActor } from "../utils/requestContext.js";

export type AuditAction =
  | "AUTH_REGISTERED"
  | "AUTH_LOGIN_SUCCEEDED"
  | "AUTH_LOGIN_FAILED"
  | "AUTH_REFRESH_REUSE_DETECTED"
  | "PIN_SET"
  | "PIN_LOCKED"
  | "MERCHANT_REGISTERED"
  | "PAYMENT_REQUEST_CANCELLED"
  | "TOPUP_COMPLETED"
  | "TRANSFER_COMPLETED"
  | "REFUND_COMPLETED"
  | "MERCHANT_PAYMENT_COMPLETED";

type AuditData = {
  userId?: string | null | undefined;
  ip?: string | null | undefined;
  requestId?: string | null | undefined;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
};

type DB = Pick<typeof prisma, "auditLog">;

export async function audit(action: AuditAction, data: AuditData = {}, db: DB = prisma){
 const d = {...currentActor(), ...data}
   return db.auditLog.create({
    data: {
      action,
      userId: d.userId ?? null,
      ip: d.ip ?? null,
      requestId: d.requestId ?? null,
      entityType: d.entityType ?? null,
      entityId: d.entityId ?? null,
      metadata: d.metadata as never,
    },
  });
}

export async function auditBestEffort(action: AuditAction, data: AuditData = {}) {
  try {
    await audit(action, data);
  } catch (err) {
    logger.error({ err, action }, "Could not write audit log");
  }
}