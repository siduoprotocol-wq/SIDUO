import {validateMemberClaims} from "./workspace-session.mjs";
export const stagingSite="https://staging.siduoprotocol.com";
export const stagingProject="https://vzqrbdgdbqfhunuthmiz.supabase.co";
export {workspaceScope} from "./workspace-session.mjs";
export const workspaceStatement="Sign in to SIDUO to view member status, manage personal invites and access the member marketplace, your own storefront and test orders. No transfers or token approvals.";
const walletPattern=/^0x[a-f0-9]{40}$/;
const codePattern=/^[0-9a-f]{64}$/;
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("");
const digest=async text=>hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text)));
const pathOk=p=>p==="/functions/v1/wallet-shop-handoff"||p==="/wallet-shop-handoff";

async function body(req){
 if(!req.body||req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return null;
 const reader=req.body.getReader(),buf=new Uint8Array(2600);let n=0;
 try {
  for(;;){const {done,value}=await reader.read();if(done)break;
   if(value.length+n>buf.length){void reader.cancel().catch(()=>{});return null;}
   buf.set(value,n);n+=value.length;
  }
  const value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(buf.subarray(0,n)));
  return value&&typeof value==="object"&&!Array.isArray(value)?value:null;
 } catch{return null;} finally{reader.releaseLock();}
}
const hasOnly=(b,keys)=>Object.keys(b).length===keys.length&&keys.every(k=>Object.hasOwn(b,k));
const isWallet=wallet=>typeof wallet==="string"&&walletPattern.test(wallet);

/**
 * @param {{url?: string, enabled?: boolean, now?: () => number,
 * verifyMember?: (token:string) => PromiseLike<unknown>,
 * rpc?: (name:string,args:Record<string,unknown>) => PromiseLike<{error?:unknown,data?:unknown}>,
 * shopSessions?: {issue:(actor:string,started:number) => PromiseLike<unknown>}|null}} config
 */
export function createShopHandoff({url,enabled,verifyMember,rpc,shopSessions,now=Date.now}={}){
 const active=url===stagingProject&&enabled===true&&typeof verifyMember==="function"&&
 typeof rpc==="function"&&typeof shopSessions?.issue==="function";
 const cors={"access-control-allow-origin":stagingSite,"access-control-allow-methods":"POST, OPTIONS",
   "access-control-allow-headers":"apikey,content-type","cache-control":"no-store","vary":"Origin"};
 const json=(status,data)=>Response.json(data,{status,headers:cors});
 const fail=(status=403)=>json(status,{error:"HANDOFF_UNAVAILABLE"});
 return async req=>{
  if(!active||req.headers.get("origin")!==stagingSite)return new Response(null,{status:403});
  const serviceUrl=new URL(req.url);
  if(!pathOk(serviceUrl.pathname)||serviceUrl.search)return fail(404);
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(req.method!=="POST")return fail(405);
  const input=await body(req);if(!input)return fail(400);
  try {
   if(input.action==="issue"&&hasOnly(input,["action","session"])&&
       typeof input.session==="string"&&input.session.length<=2048){
    let claims;
    try{claims=await verifyMember(input.session);}catch{return fail(401);}
    if(!validateMemberClaims(claims,Math.floor(now()/1000)))return fail(401);
    const code=hex(crypto.getRandomValues(new Uint8Array(32)));
    const result=await rpc("member_shop_handoff_issue",{p_wallet:claims.sub,p_digest:await digest(code),p_started_ms:claims.started_at*1000});
    if(result?.error)return fail(503);
    if(result?.data!==true)return fail();
    return json(200,{wallet:claims.sub,code,expiresAt:now()+30000});
   }
   if(input.action==="take"&&hasOnly(input,["action","wallet","code"])&&
       isWallet(input.wallet)&&typeof input.code==="string"&&codePattern.test(input.code)){
    const result=await rpc("member_shop_handoff_take",{p_wallet:input.wallet,p_digest:await digest(input.code)});
    if(result?.error)return fail(503);
    const start=result?.data;
    if(!Number.isSafeInteger(start)||start>now()||start<=now()-86400000)return fail();
    const session=await shopSessions.issue(input.wallet,start);
    if(!session)return fail(503);
    return json(200,{wallet:input.wallet,session});
   }
   return fail(400);
  }catch{return fail(503);}
 };
}
