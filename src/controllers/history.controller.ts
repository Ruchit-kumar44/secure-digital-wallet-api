import type { Request, Response } from "express";
import type { HistoryQuery, StatementQuery } from "../schemas/history.schema.js";
import { historyService } from "../services/history.service.js";
import { statementService } from "../services/statement.service.js";

export async function getListOfTransacctions(req: Request, res: Response){
  const query = res.locals.validated.query as HistoryQuery;
  res.json(await historyService.list(req.user!.id, query));
}

export async function getOneTransaction(req: Request, res: Response){
    res.json(await historyService.getOne(req.user!.id, String(req.params.reference)));
}

//for statement

export async function getStatement(req: Request, res: Response){
 const query = res.locals.validated.query as StatementQuery;
 const data = await statementService.statement(req.user!.id, query);
 res.status(200).json(data)
}