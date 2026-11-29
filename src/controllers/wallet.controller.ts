import type { Request, Response } from "express";
import { walletService } from "../services/wallet.service.js";
import { makeContext } from "../utils/idempotency.js";

export async function getWallet(req: Request, res: Response){
    res.json(await walletService.getWallet(req.user!.id));
}

export async function topUp(req: Request, res: Response){
    const idempotencyContext = makeContext(req.user!.id, res.locals.idempotencyKey, "POST/wallet/topup", {
        amount: req.body.amount,
        note: req.body.note ?? null,
    })
   const {body, replayed} =  await walletService.topUp(req.user!.id, req.body, idempotencyContext);
   if (replayed) res.setHeader("Idempotent-Replayed", "true");
   res.status(201).json(body);
}