import { z } from "zod";
import { MAX_TRANSFER_RUPEES, MIN_TOPUP_RUPEES, MIN_TRANSFER_RUPEES } from "../utils/amountLimit.js";

const reference = z.string().regex(/^TXN[0-9A-F]{12}$/, "Invalid transaction reference");

export const registerMerchantSchema = z.object({
  body: z.object({ businessName: z.string().trim().min(2).max(60) }),
});

export const createPaymentRequestSchema = z.object({
  body: z.object({
    amount: z.number().int().min(MIN_TRANSFER_RUPEES).max(MAX_TRANSFER_RUPEES),
    note: z.string().trim().max(100).optional(),
    expiresInMinutes: z.number().int().min(1).max(1440).default(15),
  }),
});

export const paymentReferenceSchema = z.object({ params: z.object({ reference }) });

export const payRequestSchema = z.object({
  params: z.object({ reference }),
  body: z.object({ pin: z.string().regex(/^\d{6}$/, "PIN must be 6 digits") }),
});

export type RegisterMerchantInput = z.infer<typeof registerMerchantSchema>["body"];
export type CreatePaymentRequestInput = z.infer<typeof createPaymentRequestSchema>["body"];