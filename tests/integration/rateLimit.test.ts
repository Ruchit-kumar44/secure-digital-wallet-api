import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../src/config/env.js", async (importOriginal) => {
  const mod = await importOriginal<typeof import("../../src/config/env.js")>();
  return { ...mod, env: { ...mod.env, rateLimitEnabled: true } };
});

import { redis } from "../../src/config/redis.js";
import { api, newPhone } from "../helpers/api.js";
import { useIntegrationDb } from "../helpers/hooks.js";

describe("rate limiting (real Redis)", () => {
  useIntegrationDb();

  beforeEach(async () => {
    await redis.flushdb();
  });

  it("returns 429 with Retry-After after 10 login attempts for one phone", async () => {
    const phone = newPhone();

    for (let i = 0; i < 10; i++) {
      const res = await api().post("/auth/login").send({ phone, password: "wrong-password" });
      expect(res.status).toBe(401);
    }

    const blocked = await api().post("/auth/login").send({ phone, password: "wrong-password" });
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers["retry-after"])).toBeGreaterThan(0);
  });

});
