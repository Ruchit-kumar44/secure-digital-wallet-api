# secure-digital-wallet-api

A production-ready, transactional REST API for a digital wallet system built with **Node.js, Express, TypeScript, PostgreSQL (Prisma), and Redis**. Designed with strict concurrency controls, double-entry ledger accounting, and containerized deployment.
- **Live Base URL:**  https://secure-digital-wallet-api.onrender.com/
- **Interactive API Docs (Swagger / OpenAPI):**  https://secure-digital-wallet-api.onrender.com/docs/
- **CI:** [![CI](https://github.com/Ruchit-kumar44/secure-digital-wallet-api/actions/workflows/ci.yml/badge.svg)](https://github.com/Ruchit-kumar44/secure-digital-wallet-api/actions/workflows/ci.yml)

> **The first request can take a minute or more.**
> The demo runs on free tiers. Render puts the app to sleep after about 15 minutes
> without traffic, and Neon suspends the database after about 5 minutes. If you
> open the link after a quiet spell, the app wakes up first, then the database
> wakes up on the first query. After that it's fast. If the page seems stuck,
> give it a minute and refresh.<br>



**Local Development Setup**

### Prerequisites:
- Node.js (v22+)
- Docker and Git

1. Clone and Configure Environment

```bash
git clone https://github.com/Ruchit-kumar44/secure-digital-wallet-api.git
cd secure-digital-wallet-api
cp .env.example .env 
# open .env and set JWT_ACCESS_SECRET to any long random string
```
2. Start PostgreSQL & Redis Containers

```bash
docker-compose up -d
```
3. Run Database Migrations & Seed System Wallet

```bash
npm install
npx prisma migrate deploy
#  npx prisma migrate deploy run migration system wallet creation
```
4. Start the Development Server

```bash
npm run start
```
The API will be available at http://localhost:3000 and docs at http://localhost:3000/docs.

**To run everything in containers instead:** `docker compose --profile app up --build`.

Tests need Postgres and Redis running (`docker compose up -d`), otherwise you'll
see Redis connection errors in the output. Then `npm test`.

Production & Deployment Notes

• Password Hashing (BCRYPT_ROUNDS=10): Tuned to 10 rounds in production to balance strong cryptographic security with predictable login latency (~100ms) on shared cloud CPU instances.
• Connection Pooling: Runtime queries route through Neon's -pooler endpoint to prevent connection exhaustion, while schema migrations execute against the direct unpooled endpoint.