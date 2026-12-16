import "dotenv/config";
import {z} from "zod"

const schema = z.object({
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  RATE_LIMIT_ENABLED: z.enum(["true", "false"]).default("true"),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  JOBS_ENABLED: z.enum(["true", "false"]).default("true"),
  TRUST_PROXY: z.coerce.number().int().min(0).default(0)
});

const parsed = schema.safeParse(process.env);
if(!parsed.success){
  console.error("Invalid environment variables:", parsed.error.issues);
  process.exit(1);
}

const e = parsed.data;

export const env = {
  port: e.PORT,
  databaseUrl: e.DATABASE_URL,
  redisUrl: e.REDIS_URL,
  jwtAccessSecret: e.JWT_ACCESS_SECRET,
  accessTtlSeconds: 30 * 60,
  refreshTtlDays: 7,
  rateLimitEnabled: e.RATE_LIMIT_ENABLED === "true", 
  bcryptRounds: e.BCRYPT_ROUNDS,
  nodeEnv: e.NODE_ENV,
  logLevel: e.LOG_LEVEL,
  jobsEnabled: e.JOBS_ENABLED === "true",
  trustProxy: e.TRUST_PROXY
}