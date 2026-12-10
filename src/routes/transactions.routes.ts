import { Router } from "express";
import { requireAuth } from "../middelware/auth.middelware.js";
import requireIdempotencyKey from "../middelware/idempotency.middelware.js";
import { refundSchema } from "../schemas/refund.schema.js";
import { Validate } from "../middelware/validate.middelware.js";
import { refundController } from "../controllers/refund.controller.js";
import { historySchema, referenceSchema } from "../schemas/history.schema.js";
import { getListOfTransacctions, getOneTransaction } from "../controllers/history.controller.js";
import { lookupLimiter, moneyLimiter } from "../middelware/limiters.js";


export const transactionRouter = Router();

//for refund
transactionRouter.post("/:reference/refund", requireAuth, moneyLimiter,  requireIdempotencyKey, Validate(refundSchema), refundController)

//for getting all transactions
transactionRouter.get("/", requireAuth, lookupLimiter, Validate(historySchema), getListOfTransacctions);
transactionRouter.get("/:reference", requireAuth, Validate(referenceSchema), getOneTransaction);