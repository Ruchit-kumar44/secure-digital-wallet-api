import { byIp, byPhone, byUser, rateLimiting } from "./rateLimit.middelware.js";

export const globalLimiter = rateLimiting({ name: "global", limit: 100, windowSeconds: 60, key: byIp });
export const registerLimiter = rateLimiting({ name: "register", limit: 10, windowSeconds: 3600, key: byIp });
export const loginIpLimiter = rateLimiting({ name: "login-ip", limit: 30, windowSeconds: 900, key: byIp });
export const loginPhoneLimiter = rateLimiting({ name: "login-phone", limit: 10, windowSeconds: 900, key: byPhone });
export const moneyLimiter = rateLimiting({ name: "money", limit: 20, windowSeconds: 60, key: byUser });
export const lookupLimiter = rateLimiting({ name: "lookup", limit: 30, windowSeconds: 60, key: byUser });