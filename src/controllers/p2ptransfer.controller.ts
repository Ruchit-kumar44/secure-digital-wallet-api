import type { Request, Response } from "express";
import { p2ptransferService } from "../services/p2ptransfer.service.js";
import { makeContext } from "../utils/idempotency.js";

export async function createTransfer(req: Request, res: Response){
  const idempontencyContext = makeContext(req.user!.id, res.locals.idempotencyKey, "POST/transfers", {
    to: req.body.to,
    amount: req.body.amount,
    note: req.body.note ?? null,
  });
  const {body, replayed} = await p2ptransferService.transfer(req.user!.id, req.body, idempontencyContext)
  if(replayed) res.setHeader("Idempotent-Replayed", "true")
  res.status(201).json(body);
}