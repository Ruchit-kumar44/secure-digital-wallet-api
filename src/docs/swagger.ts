import type { Express } from "express";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";
import swaggerUi from "swagger-ui-express";

export function mountDocs(app: Express){
    const pareseIntoJs = parse(readFileSync(resolve(process.cwd(), "openapi.yaml"), "utf-8"));
    // create GET /openapi.json endpoint that returns  parsed specification as raw JSON—handy for importing into Postman, Insomnia, or frontend code generators.
    app.get("/openapi.json", (_req, res)=> res.json(pareseIntoJs));
    app.use("/docs", swaggerUi.serve, swaggerUi.setup(pareseIntoJs, {customSiteTitle: "Secure-Digital-Wallet API docs"}))
}