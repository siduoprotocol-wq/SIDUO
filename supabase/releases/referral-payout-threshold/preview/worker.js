import {recoverMessageAddress} from "viem";
import {rewardPreviewAuth} from "../reward-preview-auth.mjs";
import {createRewardPreviewBoundary} from "../reward-preview-boundary.mjs";
import {previewSnapshot} from "../reward-snapshot-stage.mjs";
import {previewHandoff} from "../stage-wallet-handoff.mjs";
import {previewSettlement} from "../stage-receipt-settlement.mjs";
import {stageSettlementDb} from "../stage-settlement-db.mjs";
import {testReader} from "../stage-settlement-admin-route.mjs";
import html from "./index.html";
import client from "./client.txt";

const site="https://reward-payout-qa.siduo-staging.pages.dev";
const dbUrl="https://vzqrbdgdbqfhunuthmiz.supabase.co";
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
 "Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"};
const fail=status=>new Response(null,{status,headers});
const address=x=>typeof x==="string"&&/^0x[0-9a-f]{40}$/.test(x)&&!/^0x0{40}$/.test(x);

async function handle(req,env){
 const {origin:host,pathname}=new URL(req.url);
 if(host!==site)return fail(403);
 if(req.method==="GET"){
  if(pathname==="/")return new Response(html,{headers:{...headers,"Content-Type":"text/html;charset=utf-8"}});
  if(pathname==="/client.js")return new Response(client,{headers:{...headers,"Content-Type":"text/javascript;charset=utf-8"}});
  return fail(404);
 }
 const origin=req.headers.get("Origin");
 const {QA_DB:endpoint,QA_ENABLED:enabled,QA_ADMIN:adminWallet,QA_MEMBER:memberWallet,
  QA_WRITES:writesEnabled,QA_SERVICE_KEY:key,QA_TOKEN:token,QA_RAW:amountRaw,QA_BATCH:batchId}=env;
 if(origin!==site||endpoint!==dbUrl)return fail(403);
 if(req.method!=="POST")return fail(405);
 if(enabled!=="enabled"||!key||!address(adminWallet)||!address(memberWallet)||adminWallet===memberWallet)return fail(503);
 const rpc=async(name,args)=>{
  const res=await fetch(endpoint+"/rest/v1/rpc/"+name,{method:"POST",redirect:"error",
   headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},
   body:JSON.stringify(args),signal:AbortSignal.timeout(5000)});
  return res.ok?{data:await res.json()}:{error:await res.json()};
 };
 async function authRpc(op,arg){
  const {error,data}=await rpc("reward_qa_auth",{op,arg});
  if(error||data===undefined)throw Error();
  return data;
 }
 const store={issue:c=>authRpc("issue",c),load:c=>authRpc("load",c),
  activate:c=>authRpc("activate",c),session:tokenDigest=>authRpc("session",{tokenDigest})};
 const options={origin,endpoint,enabled,adminWallet,memberWallet};
 const auth=rewardPreviewAuth({...options,store,recoverMessageAddress});
 if(pathname==="/challenge"||pathname==="/login"){
  if(!/^application\/json(;|$)/i.test(req.headers.get("content-type")))return fail(415);
  let input;
  try{
   let body="";
   for await(const bytes of req.body){
    if(bytes.length>2048)return fail(413);
    body+=new TextDecoder("utf8",{fatal:true}).decode(bytes);
    if(body.length>2048)return fail(413);
   }
   input=JSON.parse(body);
  }catch{return fail(400);}
  const {status,...result}=await auth[pathname.slice(1)](input);
  return Response.json(result,{status,headers});
 }
 if(pathname!=="/reward")return fail(404);
 const readRpc=testReader(env.QA_RPC);
 const ready=writesEnabled==="enabled"&&readRpc&&address(token)&&token!=="0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f"&&
  ![adminWallet,memberWallet].includes(token)&&typeof batchId==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(batchId)&&
  typeof amountRaw==="string"&&/^[1-9][0-9]{0,77}$/.test(amountRaw)&&BigInt(amountRaw)<(1n<<256n);
 const config={chain:97,payer:adminWallet,recipient:memberWallet,amountRaw,token};
 async function dispatch({role,actor,action,input}){
  const ctx={origin,endpoint,verifiedActor:actor};
  if(action.endsWith("_snapshot")){
   if(input!==undefined)return {status:400};
   const {status,result}=await previewSnapshot({...ctx,mode:role,recipient:role==="admin"?memberWallet:undefined,rpc});
   return {status,payload:result&&{...result,plan:ready&&role==="admin"?{batchId,...config}:null}};
  }
  if(input?.batchId!==batchId)return {status:400};
  if(action==="handoff"){
   if(await readRpc("eth_chainId",[])!=="0x61")return {status:503};
   const {status,...payload}=await previewHandoff({origin,endpoint,actor,enabled:writesEnabled,preview:input,config,dbRpc:rpc});
   return {status,payload};
  }
  const db=stageSettlementDb(rpc);
  const load=db.loadForActiveAdmin;
  db.loadForActiveAdmin=async args=>{
   const row=await load(args);
   return Object.entries(config).every(([k,v])=>row?.[k]===v)?row:null;
  };
  const {status,...payload}=await previewSettlement({...ctx,body:input,configuredTestToken:token,readRpc,db});
  return {status,payload};
 }
 return createRewardPreviewBoundary({...options,writesEnabled:ready?"enabled":"disabled",
  validateSession:auth.validateSession,dispatch})(req);
}
export default {async fetch(req,env){try{return await handle(req,env);}catch{return fail(503);}}};
