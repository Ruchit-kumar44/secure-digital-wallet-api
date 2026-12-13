import type { NextFunction, Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { logger } from "../config/logger.js";
import { requestContext } from "../utils/requestContext.js";

const SAFE_ID = /^[A-Za-z0-9_-]{8,64}$/;

export function requestLogger(req: Request, res: Response, next: NextFunction){
    //to check incoming id and set to header
   const incomingRequestId = req.header("x-request-id");
   req.id = incomingRequestId && SAFE_ID.test(incomingRequestId) ? incomingRequestId : randomUUID();
   res.setHeader("X-Request-Id", req.id);


   //res.on("finish", ...) is an event listener that runs your logging code only after Express has completely finished sending the response back to the user.
   const start = process.hrtime.bigint();
   res.on("finish", ()=>{
    const durationMs = Number(process.hrtime.bigint() - start) / 1_000_000;
    const level = res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info";
    logger[level]({
        requestId: req.id,
        method: req.method,
        route:  req.route ? `${req.baseUrl}${req.route.path}` : "unmatched",
        status: res.statusCode,
        durationMs: Math.round(durationMs * 10) / 10,
        userId: req.user?.id,
    },
     "request completed",
   );
   });
    next();

};

//this middelware run after app.use(express.json)
export function bindRequestContext(req: Request, _res: Response, next: NextFunction) {
  requestContext.run({ requestId: req.id, ip: req.ip }, next);
}
