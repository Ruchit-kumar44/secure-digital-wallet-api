import { prisma } from "../config/prisma.js";
import { runCleanup } from "../jobs/cleanup.js";


//This uses top-level await, which works in your ESM setup
console.log(await runCleanup());
await prisma.$disconnect();