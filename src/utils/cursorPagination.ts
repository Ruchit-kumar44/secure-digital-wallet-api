export const encodeCursor = (id: string) => Buffer.from(id, "utf8").toString("base64url");
export const decodeCursor = (cursor: string) => Buffer.from(cursor, "base64url").toString("utf8");