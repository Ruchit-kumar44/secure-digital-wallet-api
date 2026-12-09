import { Router } from "express";
import { requireAuth } from "../middelware/auth.middelware.js";
import { Validate } from "../middelware/validate.middelware.js";
import { createPaymentRequestSchema, paymentReferenceSchema, registerMerchantSchema } from "../schemas/merchant.schema.js";
import { cancelPaymentRequest, createPaymentRequest, getMerchantProfile, registerMerchant } from "../controllers/merchant.controller.js";
import requireIdempotencyKey from "../middelware/idempotency.middelware.js";

export const merchantRouter = Router();

// merchant.routes.ts
merchantRouter.post("/", requireAuth, Validate(registerMerchantSchema), registerMerchant);
merchantRouter.get("/me", requireAuth, getMerchantProfile);
merchantRouter.post("/payment-requests", requireAuth, requireIdempotencyKey, Validate(createPaymentRequestSchema), createPaymentRequest);
merchantRouter.post("/payment-requests/:reference/cancel", requireAuth, Validate(paymentReferenceSchema), cancelPaymentRequest);