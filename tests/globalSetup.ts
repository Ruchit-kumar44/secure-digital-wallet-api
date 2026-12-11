import PG from "pg";
import { TEST_DATABASE_URL } from "./testEnv.js";
import {  execSync } from "node:child_process";



export async function setup(){
    const dbName = new URL(TEST_DATABASE_URL).pathname.slice(1);
   if (!dbName.endsWith("_test")) {
    throw new Error(`Refusing to use "${dbName}" as a test database`);
  }

  const admin = new PG.Client({connectionString: TEST_DATABASE_URL.replace(/\/[^/]+$/, "/postgres")});
  await admin.connect();
  const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
   if (exists.rowCount === 0) await admin.query(`CREATE DATABASE "${dbName}"`);
  await admin.end();

  execSync("npx prisma migrate deploy", {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
  })

}