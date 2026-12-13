// import "dotenv/config";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://wallet:wallet@localhost:5432/wallet_test";

export const TEST_ENV = {
  DATABASE_URL: TEST_DATABASE_URL,
  REDIS_URL: process.env.TEST_REDIS_URL ?? "redis://localhost:6379/1",
  JWT_ACCESS_SECRET: "test-secret-test-secret-test-secret-123456",
  RATE_LIMIT_ENABLED: "false",
  BCRYPT_ROUNDS: "4",
  LOG_LEVEL: "silent",
  JOBS_ENABLED: "false"
};