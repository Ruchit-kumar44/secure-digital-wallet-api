import pino from "pino";
import { env } from "./env.js";
import { requestContext } from "../utils/requestContext.js";


export const logger = pino({
 level: env.logLevel,
 redact: {
    paths: [
      "req.headers.authorization",
      "*.password",
      "*.pin",
      "*.pinHash",
      "*.passwordHash",
      "*.refreshToken",
    ],
    censor: "[redacted]"
 }, 

 mixin: ()=>{
    const c = requestContext.getStore();
    return c ? { requestId: c.requestId, userId: c.userId } : {};
 },
 ...(env.nodeEnv === "development" ? { transport: { target: "pino-pretty" } } : {}),
});