import { z } from "zod";

export const refundSchema = z.object({
  params: z.object({
    reference: z.string().regex(/^TXN[0-9A-F]{12}$/, "Invalid transaction reference"),
  }),
  body: z.object({
    pin: z.string().regex(/^\d{6}$/, "PIN must be 6 digits"),
  }),
});