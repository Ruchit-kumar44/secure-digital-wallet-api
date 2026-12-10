import { Router } from "express";
import { requireAuth } from "../middelware/auth.middelware.js";
import { Validate } from "../middelware/validate.middelware.js";
import { paymentReferenceSchema, payRequestSchema } from "../schemas/merchant.schema.js";
import { getPaymentRequest, payRequest } from "../controllers/requestPayment.controller.js";
import requireIdempotencyKey from "../middelware/idempotency.middelware.js";
import { lookupLimiter, moneyLimiter } from "../middelware/limiters.js";

export const requestPaymentRouter = Router();

requestPaymentRouter.get("/:reference", requireAuth, lookupLimiter, Validate(paymentReferenceSchema), getPaymentRequest);

requestPaymentRouter.post("/:reference/pay", requireAuth, moneyLimiter,  requireIdempotencyKey, Validate(payRequestSchema), payRequest);