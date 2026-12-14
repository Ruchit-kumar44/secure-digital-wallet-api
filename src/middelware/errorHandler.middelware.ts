import type { NextFunction, Request, Response } from "express";
import { AppError } from "../utils/appError.js";
import { logger } from "../config/logger.js";

export function notFound(req: Request, res: Response){
  res.status(404).json({ error: "Route  not found", requestId: req.id});
}

export function errorHandler(err: Error, req: Request, res: Response, _next: NextFunction){
  
  //this handle 
  if (err instanceof AppError) {
    // it checks if err.details contains retryAfterSeconds and attaches the standard HTTP Retry-After header so the client app knows when to try again
    const retry = (err.details as { retryAfterSeconds?: number } | undefined)?.retryAfterSeconds;
    if (err.statusCode === 429 && typeof retry === "number") res.setHeader("Retry-After", String(retry));
    return res.status(err.statusCode).json({ error: err.message, details: err.details, requestId: req.id });
  }

  //Handle Express / Middleware Client Errors (400–499)
  const status = (err as { status?: number }).status;
  if (status && status >= 400 && status < 500) {
    return res.status(status).json({ error: "Bad request", requestId: req.id });
  }

  logger.error({ err, requestId: req.id }, "Unhandled error");
  res.status(500).json({ error: "Internal server error", requestId: req.id });
}