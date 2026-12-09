import type { Request, Response } from "express";
import { merchantService } from "../services/merchant.service.js";
import { makeContext } from "../utils/idempotency.js";

export async function registerMerchant(req: Request, res: Response) {
  res.status(201).json(await merchantService.register(req.user!.id, req.body));
}

export async function getMerchantProfile(req: Request, res: Response) {
  res.json(await merchantService.getProfile(req.user!.id));
}

export async function createPaymentRequest(req: Request, res: Response) {
  const ctx = makeContext(req.user!.id, res.locals.idempotencyKey, "POST /merchants/payment-requests", {
    amount: req.body.amount,
    note: req.body.note ?? null,
    expiresInMinutes: req.body.expiresInMinutes,
  });
  const { body, replayed } = await merchantService.createPaymentRequest(req.user!.id, req.body, ctx);
  if (replayed) res.setHeader("Idempotent-Replayed", "true");
  res.status(201).json(body);
}

export async function cancelPaymentRequest(req: Request, res: Response) {
  res.json(await merchantService.cancelPaymentRequest(req.user!.id, String(req.params.reference)));
}