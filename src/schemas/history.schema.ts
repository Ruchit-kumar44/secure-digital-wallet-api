import z from "zod";

const reference = z.string().regex(/^TXN[0-9A-F]{12}$/, "Invalid transaction reference");

export const historySchema = z.object({
    query: z.object({
        limit: z.coerce.number().int().min(1).max(50).default(20),
      cursor: z.string().min(1).max(100).optional(),
      type: z.enum(["TOPUP", "TRANSFER", "MERCHANT_PAYMENT", "REFUND"]).optional(),
      status: z.enum(["PENDING", "SUCCESS", "FAILED", "REVERSED"]).optional(),
      from: z.coerce.date().optional(),
      to: z.coerce.date().optional(),
    })
    .refine((q) => !q.from || !q.to || q.from < q.to, "'from' must be earlier than 'to'"),

})

export const referenceSchema = z.object({ params: z.object({ reference }) });


export const statementSchema = z.object({
  query: z.object({
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must look like 2026-11"),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    cursor: z.string().min(1).max(100).optional(),
  }),
});

export type HistoryQuery = z.infer<typeof historySchema>["query"];
export type StatementQuery = z.infer<typeof statementSchema>["query"];