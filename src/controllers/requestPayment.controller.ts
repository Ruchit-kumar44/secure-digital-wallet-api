import type { Request, Response } from "express";
import { paymentService } from "../services/requestPayment.service.js";
import { makeContext } from "../utils/idempotency.js";

export async function getPaymentRequest(req: Request, res: Response) {
  res.json(await paymentService.getRequest(String(req.params.reference)));
}

export async function payRequest(req: Request, res: Response) {
  const reference = String(req.params.reference);
  const ctx = makeContext(req.user!.id, res.locals.idempotencyKey, "POST /payments/:reference/pay", { reference });
  const { body, replayed } = await paymentService.pay(req.user!.id, reference, req.body.pin, ctx);
  if (replayed) res.setHeader("Idempotent-Replayed", "true");
  res.status(201).json(body);
}