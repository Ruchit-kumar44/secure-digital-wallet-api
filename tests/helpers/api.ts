import request from "supertest";
import { app } from "../../src/server"
import { randomUUID } from "node:crypto";
import { expect } from "vitest";
import { prisma } from "../../src/config/prisma";

export const api = ()=> request(app)

export type TestUser = {
  id: string;
  phone: string;
  upiId: string;
  token: string;
  refreshToken: string;
  pin: string;
}

let counter = 0;
export const newPhone = () =>
  `9${String(Date.now()).slice(-6)}${String(counter++ % 1000).padStart(3, "0")}`;

export const auth = (u: TestUser) => ({ Authorization: `Bearer ${u.token}` });

export async function topup(user: TestUser, amount: number, key = randomUUID()){
   const res = await api().post("/wallet/top-up").set(auth(user)).set("Idempotency-Key", key).send({ amount });
   expect(res.status).toBe(201);
   return res.body;
}

export async function createUser(opts: { pin?: string | null; balance?: number } = {}): Promise<TestUser> {
  const phone = newPhone();
  const password = "password123";

  const reg = await api().post("/auth/register").send({ name: "Test User", phone, password });
  expect(reg.status).toBe(201);
  const login = await api().post("/auth/login").send({ phone, password });
  expect(login.status).toBe(200);

  const user: TestUser = {
    id: reg.body.id,
    phone,
    upiId: reg.body.upiId,
    token: login.body.accessToken,
    refreshToken: login.body.refreshToken,
    pin: "123456",
  };

   if (opts.pin !== null) {
    const res = await api().post("/users/me/pin").set(auth(user)).send({ pin: user.pin });
    expect(res.status).toBe(204);
  }
  if (opts.balance) await topup(user, opts.balance);
  return user;
}

export function transfer(from: TestUser, to: string, amount: number, opts: { pin?: string; key?: string } = {}) {
  return api()
    .post("/transfers")
    .set(auth(from))
    .set("Idempotency-Key", opts.key ?? randomUUID())
    .send({ to, amount, pin: opts.pin ?? from.pin });
}

export function refund(user: TestUser, reference: string, opts: { pin?: string; key?: string } = {}) {
  return api()
    .post(`/transactions/${reference}/refund`)
    .set(auth(user))
    .set("Idempotency-Key", opts.key ?? randomUUID())
    .send({ pin: opts.pin ?? user.pin });
}

export async function makeMerchant(user: TestUser) {
  const res = await api().post("/merchants").set(auth(user)).send({ businessName: "Test Cafe" });
  expect(res.status).toBe(201);
}


export function createPaymentRequest(merchant: TestUser, amount: number, opts: { expiresInMinutes?: number } = {}) {
  return api()
    .post("/merchants/payment-requests")
    .set(auth(merchant))
    .set("Idempotency-Key", randomUUID())
    .send({ amount, ...opts });
}

export function payRequest(customer: TestUser, reference: string, opts: { pin?: string; key?: string } = {}) {
  return api()
    .post(`/payments/${reference}/pay`)
    .set(auth(customer))
    .set("Idempotency-Key", opts.key ?? randomUUID())
    .send({ pin: opts.pin ?? customer.pin });
}

export async function balanceOf(user: TestUser): Promise<bigint> {
  const res = await api().get("/wallet").set(auth(user));
  return BigInt(res.body.balance);
}


export async function walletIdOf(user: TestUser) {
  return (await prisma.wallet.findUniqueOrThrow({ where: { userId: user.id } })).id;
}