import type { NextFunction, Request, Response } from "express";
import { AppError } from "../utils/appError.js";

export default function requireIdempotencyKey(req: Request, res: Response, next: NextFunction){
    const key = req.header("Idempotency-Key");
    if (!key) throw new AppError(400, "Idempotency-Key header is required");
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) {
      throw new AppError(400, "Idempotency-Key must be 8-64 characters: letters, digits, - or _");
    }
    res.locals.idempotencyKey = key;
    next();
}