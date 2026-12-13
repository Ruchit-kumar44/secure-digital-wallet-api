//Express's default TypeScript definition for Request does not include a .id and .user property. To teach TypeScript that you added req.id, we use declaration merging

declare global {
  namespace Express {
    interface Request {
      user?: { id: string; role: string };
      id: string;
    }
  }
}
export {};