import type { Request, Response } from "express";
import { makeContext } from "../utils/idempotency.js";
import { refundService } from "../services/refund.service.js";

export async function refundController(req: Request, res: Response){
    const reference = String(req.params.reference);
    const ctx = makeContext(req.user!.id, res.locals.idempotencyKey, "POST /transactions/:reference/refund", { reference });
    const { body, replayed } = await refundService(req.user!.id, reference, req.body.pin, ctx);
  if (replayed) res.setHeader("Idempotent-Replayed", "true");
  res.status(201).json(body);
}

