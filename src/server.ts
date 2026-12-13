import  express  from "express";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middelware/errorHandler.middelware.js";
import authRouter from "./routes/auth.routes.js";
import userRouter from "./routes/user.route.js";
import { walletRouter } from "./routes/wallet.routes.js";
import { p2ptransferRouter } from "./routes/p2ptransfer.js";
import { transactionRouter } from "./routes/transactions.routes.js";
import { merchantRouter } from "./routes/merchant.routes.js";
import { requestPaymentRouter } from "./routes/requestPayment.routes.js";
import { globalLimiter } from "./middelware/limiters.js";
import { bindRequestContext, requestLogger } from "./middelware/requestLogger.middelware.js";

export const app = express();

app.use(requestLogger)

app.use(express.json());

app.use(bindRequestContext)

//rate limiter for all request
app.use(globalLimiter);


app.use("/auth", authRouter);
app.use("/users", userRouter);
app.use("/wallet", walletRouter);
app.use("/transfers", p2ptransferRouter)
app.use("/transactions", transactionRouter);
app.use("/merchants", merchantRouter);
app.use("/requestPayments", requestPaymentRouter)

//errorhandler middelwares
app.use(notFound);
app.use(errorHandler);

app.listen(env.port, ()=>{
    console.log("server is running")
})