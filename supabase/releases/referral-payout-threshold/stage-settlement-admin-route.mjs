import { settleStageReferral } from "./stage-receipt-settlement.mjs";
import { stageSettlementDb } from "./stage-settlement-db.mjs";
const methods=new Set(["eth_chainId","eth_getTransactionByHash","eth_getTransactionReceipt","eth_getBlockByNumber"]);
const envelopeKeys=new Set(["action","admin","id","applicant","session","operation_nonce","stage_reward_receipt"]);
export async function stageSettlementAdminRoute({origin,endpoint,enabled,token,rpcUrl,verifiedActor,body,dbRpc,fetcher=fetch}){
 if(origin!=="https://staging.siduoprotocol.com"||endpoint!=="https://vzqrbdgdbqfhunuthmiz.supabase.co")return {status:403};
 if(!verifiedActor)return {status:401};
 if(!body||body.admin!==verifiedActor||body.id!==null||body.applicant!==null||Object.keys(body).some(k=>!envelopeKeys.has(k)))return {status:400};
 if(enabled!=="enabled"||!rpcUrl)return {status:503};
 const readRpc=testReader(rpcUrl,fetcher);
 if(!readRpc)return {status:503};
 return settleStageReferral({origin,endpoint,verifiedActor,body:body.stage_reward_receipt,configuredTestToken:token,readRpc,db:stageSettlementDb(dbRpc)});
}
export function testReader(rpcUrl,fetcher=fetch){
 let url;
 try{
  url=new URL(rpcUrl);
  if(url.protocol!=="https:"||url.username||url.password||url.hash) return null;
 }catch{return null;}
 let id=0;
 async function readRpc(method,params){
  if(!methods.has(method)) throw Error("Unsupported readonly RPC");
  const requestId=++id;
  const response=await fetcher(url.href,{
   method:"POST",redirect:"error",headers:{"content-type":"application/json"},
   body:JSON.stringify({jsonrpc:"2.0",id:requestId,method,params}),signal:AbortSignal.timeout(4500)
  });
  if(!response.ok)throw Error("Read RPC unavailable");
  const payload=await response.json();
  if(payload?.jsonrpc!=="2.0"||payload?.id!==requestId||payload.error||!Object.hasOwn(payload,"result"))throw Error("Read RPC invalid");
  return payload.result;
 }
 return readRpc;
}
