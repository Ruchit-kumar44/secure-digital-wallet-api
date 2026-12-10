import { Router } from "express";
import { requireAuth } from "../middelware/auth.middelware.js";
import { getWallet, topUp } from "../controllers/wallet.controller.js";
import { Validate } from "../middelware/validate.middelware.js";
import { topUpSchema } from "../schemas/wallet.schema.js";
import requireIdempotencyKey from "../middelware/idempotency.middelware.js";
import { getStatement } from "../controllers/history.controller.js";
import { statementSchema } from "../schemas/history.schema.js";
import { moneyLimiter } from "../middelware/limiters.js";


export const walletRouter = Router();

walletRouter.get("/", requireAuth, getWallet);
walletRouter.post("/topup", requireAuth, moneyLimiter,  requireIdempotencyKey, Validate(topUpSchema), topUp)


//route for getstatment
walletRouter.get("/statement", requireAuth, Validate(statementSchema), getStatement);