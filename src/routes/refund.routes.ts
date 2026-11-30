import { Router } from "express";
import { requireAuth } from "../middelware/auth.middelware.js";
import requireIdempotencyKey from "../middelware/idempotency.middelware.js";
import { refundSchema } from "../schemas/refund.schema.js";
import { Validate } from "../middelware/validate.middelware.js";
import { refundController } from "../controllers/refund.controller.js";


export const transactionRouter = Router();

transactionRouter.post("/:reference/refund", requireAuth, requireIdempotencyKey, Validate(refundSchema), refundController)