import type { NextFunction, Request, Response } from "express";
import { AppError } from "../utils/appError.js";

export function notFound(req: Request, res: Response){
    res.status(404).json({ error: "Route  not found" });
}

export function errorHandler(err: Error, req: Request, res: Response, next: NextFunction){
  
  if (err instanceof AppError) {
    const retry = (err.details as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds;
    if (err.statusCode === 429 && typeof retry === "number") res.setHeader("Retry-After", String(retry));
    return res.status(err.statusCode).json({ error: err.message, details: err.details });
  }

  // if(err instanceof  AppError){
  //   return res.status(err.statusCode).json({
  //     error: err.message,
  //     details: err.details
  //   })
  // }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
}