import { afterAll, afterEach, beforeEach } from "vitest";
import { resetDb } from "./db";
import { redis } from "../../src/config/redis.js";
import { assertInvariants } from "./invariants";
import { prisma } from "../../src/config/prisma";


export  function useIntegrationDb(){
    beforeEach(async()=>{
        await resetDb();
    });
    
    afterEach(async()=>{
        await assertInvariants();
    });
    afterAll(async()=>{
        await prisma.$disconnect();
        redis.disconnect();
    });
}