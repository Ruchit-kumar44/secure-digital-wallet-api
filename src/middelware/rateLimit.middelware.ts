import type { NextFunction, Request, Response  } from "express";
import { env } from "../config/env.js";
import { redis } from "../config/redis.js";
import { AppError } from "../utils/appError.js";
import { logger } from "../config/logger.js";


const SCRIPT = `
local count = redis.call("INCR", KEYS[1])
if count == 1 then redis.call("PEXPIRE", KEYS[1], ARGV[1]) end
local ttl = redis.call("PTTL", KEYS[1])
return { count, ttl }
`;

type Options = {
  name: string;
  limit: number;
  windowSeconds: number;
  key: (req: Request) => string | null;
};

export function rateLimiting(o: Options){
 return async (req: Request, _res: Response, next: NextFunction) =>{

   if(!env.rateLimitEnabled) return next();
   const id = o.key(req);
   if(!id) return next();

   try{
     const [count, ttl] = (await redis.eval(
        SCRIPT,
        1,
        `rl:${o.name}:${id}`,
        o.windowSeconds * 1000,
     )) as [number, number];

     //if count is greater than limit 
       if (count > o.limit) {
        const retryAfterSeconds = Math.max(1, Math.ceil(ttl / 1000));
        throw new AppError(429, "Too many requests, please slow down", { retryAfterSeconds });
      }
   } catch(e){
      if (e instanceof AppError) throw e;
      logger.warn({err: e}, "Rate limiter unavailable, allowing request:");
   }
   next();
 }
}

export const byIp = (req: Request) => req.ip ?? null;
export const byUser = (req: Request) => req.user?.id ?? null;
export const byPhone = (req: Request) =>
  typeof req.body?.phone === "string" ? req.body.phone : null;