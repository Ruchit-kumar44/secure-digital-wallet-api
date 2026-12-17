import  express  from "express";
import { env } from "./config/env.js";
import { errorHandler, notFound} from "./middelware/errorHandler.middelware.js";
import authRouter from "./routes/auth.routes.js";
import userRouter from "./routes/user.route.js";
import { walletRouter } from "./routes/wallet.routes.js";
import { p2ptransferRouter } from "./routes/p2ptransfer.route.js";
import { transactionRouter } from "./routes/transactions.routes.js";
import { merchantRouter } from "./routes/merchant.routes.js";
import { requestPaymentRouter } from "./routes/requestPayment.routes.js";
import { globalLimiter } from "./middelware/limiters.js";
import { bindRequestContext, requestLogger } from "./middelware/requestLogger.middelware.js";
import { logger } from "./config/logger.js";
import { startJobs } from "./jobs/index.js";
import { prisma } from "./config/prisma.js";
import { redis } from "./config/redis.js";
import { mountDocs } from "./docs/swagger.js";

export const app = express();
//// Tell Express: "Trust the 1st proxy in front of you (Render)"
app.set("trust proxy", env.trustProxy);

app.use(requestLogger)

app.use(express.json());

app.use(bindRequestContext)

//openapi swagger ui helper function test api 
mountDocs(app)

app.get("/", (req, res)=>{
  res.status(200).json({
    info: "welcome to secure-digital-wallet-api go to /docs to test API endpoints in swaggwer ui"
  })
})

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

const server = app.listen(env.port, ()=> logger.info({port: env.port}, "Server started"))

const stopJobs = env.jobsEnabled ? startJobs() : () => {};


//handles Graceful Shutdown and Unhandled Error Catching
// Instead of killing your server instantly mid-payment when  press Ctrl+C or deploy new code, it safely finishes active money transfers before closing the database and exiting
async function shutdown(signal: string) {
  logger.info({ signal }, "Shutting down");
  stopJobs();
  server.close(async () => {
    await prisma.$disconnect();
    redis.disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("unhandledRejection", (reason) => logger.error({ err: reason }, "Unhandled rejection"));