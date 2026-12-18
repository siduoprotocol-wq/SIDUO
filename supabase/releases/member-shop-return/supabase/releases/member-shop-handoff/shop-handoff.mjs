import {validateMemberClaims,workspaceExpiry} from "./workspace-session.mjs";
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
 * shopSessions?: {issue:(actor:string,started:number) => PromiseLike<unknown>,
 * verify?:(token:string) => PromiseLike<{actor:string,startedAt:number,expiresAt:number}|null>}|null,
 * reverse?: {grant:(wallet:string,started:number) => PromiseLike<string>,
 * verify:(grant:string) => PromiseLike<{wallet?:unknown,started?:unknown}>,
 * member:(wallet:string,started:number,expires:number) => PromiseLike<string>,
 * profile:(wallet:string) => PromiseLike<{status?:unknown,created_at?:unknown,reviewed_at?:unknown}|null>}}} config
 */
export function createShopHandoff({url,enabled,verifyMember,rpc,shopSessions,reverse,now=Date.now}={}){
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
    const continuation=reverse?await reverse.grant(input.wallet,start):undefined;
    return json(200,{wallet:input.wallet,session,...(continuation?{continuation}:{})});
   }
   if(reverse&&input.action==="return_issue"&&hasOnly(input,["action","session","continuation"])&&
     typeof input.session==="string"&&input.session.length<=180&&
     typeof input.continuation==="string"&&input.continuation.length<=2048){
    let live,grant;
    try{[live,grant]=await Promise.all([shopSessions.verify?.(input.session),reverse.verify(input.continuation)]);}catch{return fail(401);}
    if(!live||!grant||!isWallet(live.actor)||grant.wallet!==live.actor||grant.started!==live.startedAt||
      !Number.isSafeInteger(live.startedAt)||live.startedAt%1000!==0||!Number.isSafeInteger(live.expiresAt)||
      workspaceExpiry(Math.floor(now()/1000),live.startedAt/1000)===null)return fail(401);
    const expiresAt=Math.min(now()+30000,live.expiresAt,live.startedAt+86400000);
    if(expiresAt<=now())return fail(401);
    const code=hex(crypto.getRandomValues(new Uint8Array(32)));
    const result=await rpc("shop_member_return_issue",{p_wallet:live.actor,p_digest:await digest(code),
      p_started_ms:live.startedAt,p_ends_ms:expiresAt});
    if(result?.error)return fail(503);
    if(result?.data!==true)return fail();
    return json(200,{wallet:live.actor,code,expiresAt});
   }
   if(reverse&&input.action==="return_take"&&hasOnly(input,["action","wallet","code"])&&
     isWallet(input.wallet)&&typeof input.code==="string"&&codePattern.test(input.code)){
    const result=await rpc("shop_member_return_take",{p_wallet:input.wallet,p_digest:await digest(input.code)});
    if(result?.error)return fail(503);
    const start=result?.data;
    if(typeof start!=="number"||!Number.isSafeInteger(start)||start%1000!==0)return fail();
    const profile=await reverse.profile(input.wallet);
    if(!profile||!["approved","paid"].includes(String(profile.status)))return fail();
    const expires=workspaceExpiry(Math.floor(now()/1000),start/1000);
    if(expires===null)return fail();
    const session=await reverse.member(input.wallet,start,expires);
    return json(200,{wallet:input.wallet,registration:{status:profile.status,created_at:profile.created_at,
      reviewed_at:profile.reviewed_at},session,expires_at:expires*1000});
   }
   return fail(400);
  }catch{return fail(503);}
 };
}
