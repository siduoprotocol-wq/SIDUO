import {createIncomingAdminPreview} from "./admin-preview.mjs";
import {createMemberRecoveryPreview} from "./member-recovery.mjs";

const site="https://staging.siduoprotocol.com";
const project="https://vzqrbdgdbqfhunuthmiz.supabase.co";
const prefix="/functions/v1/wallet-shop-incoming-preview";
const wallet=/^0x[0-9a-f]{40}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const tx=/^0x[0-9a-f]{64}$/;
const spec=new Map([["recent",[]],["issue",["id"]],["resume",["id"]],["report",["id","hash"]]]);
const errorCodes=new Map([["MEMBER_REQUIRED",403],["INCOMING_COLLECTION_PAUSED",409],
 ["INCOMING_SELF_SEND",409],["INCOMING_INSTRUCTION_NOT_FOUND",404],["INCOMING_REPORT_LIMIT",429]]);
const proofCodes=new Map([["invalid",400],["member_session_required",401],["not_found",404],
 ["report_limit",429],["unavailable",503],["disabled",503],["receipt_conflict",409]]);

async function readBody(req){
 if(req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json"||!req.body)return null;
 const reader=req.body.getReader();
 const data=new Uint8Array(1024);let n=0;
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   if(n+value.length>data.length){void reader.cancel().catch(()=>{});return null;}
   data.set(value,n);n+=value.length;
  }
  return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(data.subarray(0,n)));
 }catch{return null;}finally{reader.releaseLock();}
}

// No runtime entrypoint or real RPC provider. The host must supply a shared
// admission check for authenticated member operations before enabling it.
export function createIncomingPreviewApi(config={}){
 const {supabaseUrl,enabled,memberSessions,rpc,checkAdmission,allowFixtureHash}=config;
 const active=enabled===true&&supabaseUrl===project&&typeof memberSessions?.verify==="function"&&
  typeof config.adminSessions?.verify==="function"&&typeof config.recover==="function"&&
  typeof rpc==="function"&&typeof config.readRpc==="function"&&typeof checkAdmission==="function";
 const admin=createIncomingAdminPreview(config);
 const proof=createMemberRecoveryPreview(config);
 const headers={"access-control-allow-origin":site,"access-control-allow-methods":"POST, OPTIONS",
  "access-control-allow-headers":"apikey, content-type, x-siduo-shop-session","cache-control":"no-store","vary":"Origin"};
 const json=(status,body)=>Response.json(body,{status,headers});
 return async req=>{
  if(!active||req.headers.get("origin")!==site)return new Response(null,{status:403});
  const url=new URL(req.url);
  if(url.search)return json(404,{error:"NOT_FOUND"});
  if(url.pathname===prefix)return admin(req);
  if(url.pathname!==prefix+"/member")return json(404,{error:"NOT_FOUND"});
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return json(405,{error:"METHOD_NOT_ALLOWED"});
  try{
   const sessionToken=req.headers.get("x-siduo-shop-session");
   const session=await memberSessions.verify(sessionToken);
   if(typeof session?.actor!=="string"||!wallet.test(session.actor))return json(401,{error:"MEMBER_SESSION_REQUIRED"});
   const body=await readBody(req);
   const op=body?.operation, keys=spec.get(op);
   if(!keys||!body||Array.isArray(body)||Object.keys(body).length!==keys.length+1||
      !keys.every(key=>Object.hasOwn(body,key)&&typeof body[key]==="string")||
      (body.id!==undefined&&!uuid.test(body.id))||(body.hash!==undefined&&
       (!tx.test(body.hash.toLowerCase())||/^0x0{64}$/.test(body.hash))))
    return json(400,{error:"INVALID_INPUT"});
   const normalized=op==="report"?body.hash.toLowerCase():null;
   if(op==="report" && (typeof allowFixtureHash!=="function" || await allowFixtureHash(normalized)!==true))
    return json(400,{error:"FIXTURES_ONLY"});
   if(await checkAdmission({actor:session.actor,operation:op})!==true)
    return json(429,{error:"TRY_LATER"});
   if(op==="report"){
    const data=await proof({sessionToken,instructionId:body.id,hash:normalized});
    return json(proofCodes.get(data.state)??200,{data});
   }
   const result=await rpc("incoming_so_instruction_request",{p_actor:session.actor,p_op:op,p_key:body.id??null,p_hash:null});
   if(!result||result.error||!Object.hasOwn(result,"data")){
    const code=result?.error?.message;
    return json(errorCodes.get(code)??503,{error:errorCodes.has(code)?code:"UNAVAILABLE"});
   }
   return json(200,{data:result.data});
  }catch{return json(503,{error:"UNAVAILABLE"});}
 };
}
