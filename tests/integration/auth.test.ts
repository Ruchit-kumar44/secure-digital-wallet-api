import { describe, expect, it } from "vitest";
import { prisma } from "../../src/config/prisma.js";
import { api, auth, createUser, newPhone } from "../helpers/api.js";
import { useIntegrationDb } from "../helpers/hooks.js";

describe("auth", () => {
  useIntegrationDb();

  it("registers a user, creates a wallet, and never returns secrets", async () => {
    const phone = newPhone();
    const res = await api().post("/auth/register").send({ name: "Vanisha", phone, password: "password123" });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ phone, upiId: `${phone}@paywallet` });
    expect(res.body).not.toHaveProperty("passwordHash");

    const wallet = await prisma.wallet.findUnique({ where: { userId: res.body.id } });
    expect(wallet?.balance).toBe(0n);
  });

  it("stores passwords and PINs as bcrypt hashes", async () => {
    const bcryptRegex = /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/;

    const user = await createUser();
    const row = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(row.passwordHash).toMatch(bcryptRegex);
    expect(row.pinHash).toMatch(bcryptRegex);
  });

  it("rejects a duplicate phone with 409", async () => {
    const phone = newPhone();
    const body = { name: "Vanisha", phone, password: "password123" };
    expect((await api().post("/auth/register").send(body)).status).toBe(201);
    expect((await api().post("/auth/register").send(body)).status).toBe(409);
  });

  it("returns field-level details for invalid input", async () => {
    const res = await api().post("/auth/register").send({ name: "V", phone: "123", password: "x" });
    expect(res.status).toBe(400);
    const fields = (res.body.details as { field: string }[]).map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(["body.name", "body.phone", "body.password"]));
  });

  it("gives the same error for a wrong password and an unknown phone", async () => {
    const user = await createUser();
    const wrongPassword = await api().post("/auth/login").send({ phone: user.phone, password: "wrong-password" });
    const unknownPhone = await api().post("/auth/login").send({ phone: "9000000001", password: "password123" });

    expect(wrongPassword.status).toBe(401);
    expect(unknownPhone.status).toBe(401);
    expect(wrongPassword.body.error).toBe(unknownPhone.body.error);
  });

  it("protects routes without a valid token", async () => {
    expect((await api().get("/wallet")).status).toBe(401);
    expect((await api().get("/wallet").set({ Authorization: "Bearer garbage" })).status).toBe(401);
  });

  it("rotates refresh tokens and revokes the family when one is reused", async () => {
    const user = await createUser({ pin: null });

    const first = await api().post("/auth/refresh").send({ refreshToken: user.refreshToken });
    expect(first.status).toBe(200);
    expect(first.body.refreshToken).not.toBe(user.refreshToken);

    const reuse = await api().post("/auth/refresh").send({ refreshToken: user.refreshToken });
    expect(reuse.status).toBe(401);

    const newTokenAfterReuse = await api().post("/auth/refresh").send({ refreshToken: first.body.refreshToken });
    expect(newTokenAfterReuse.status).toBe(401);
  });

  it("lets a user set a PIN only once", async () => {
    const user = await createUser({ pin: null });
    expect((await api().post("/users/me/pin").set(auth(user)).send({ pin: "123456" })).status).toBe(204);
    expect((await api().post("/users/me/pin").set(auth(user)).send({ pin: "654321" })).status).toBe(409);
  });
});