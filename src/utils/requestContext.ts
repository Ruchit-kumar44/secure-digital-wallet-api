import { AsyncLocalStorage } from "node:async_hooks";

export type RequestContext = { 
  requestId: string; 
  ip?: string | undefined;
  userId?: string 
};

//requestContext creates a request-scoped storage container that holds metadata across async calls, without passing data as parameter in function
export const requestContext = new AsyncLocalStorage<RequestContext>();


//safely reads and extracts requestId, userId, and ip from  active storage
export function currentActor(){
    const c = requestContext.getStore()
    return{  requestId: c?.requestId,  userId: c?.userId, ip: c?.ip,}
}