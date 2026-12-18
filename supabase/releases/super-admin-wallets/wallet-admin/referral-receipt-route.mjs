import { verifyAndRecordReferralReceipt } from "../../referral-proof-rehearsal/receipt-verifier.mjs";

const tx=/^0x[a-f0-9]{64}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[0-9a-f]{12}$/;
const errorCodes=new Set(["ADMIN_REQUIRED","REVIEW_CONFLICT","REVIEW_EXPIRED","REWARD_ALREADY_RESERVED","REWARD_DUPLICATE"]);
const maxBytes=1024*1024;
export function isReceiptInput(v){
  return v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===2&&
    typeof v.inviteeId==="string"&&uuid.test(v.inviteeId)&&typeof v.txHash==="string"&&tx.test(v.txHash);
}
export function parseReceiptEndpoint(value){
  if(typeof value!=="string"||!value||value.length>2048)return null;
  try{const url=new URL(value);return url.protocol==="https:"&&!url.username&&!url.password&&!url.hash?url:null;}catch{return null;}
}
function validRpc(method,params){
  if(!Array.isArray(params))return false;
  if(method==="eth_chainId")return params.length===0;
  if(method==="eth_getTransactionByHash"||method==="eth_getTransactionReceipt")return params.length===1&&typeof params[0]==="string"&&tx.test(params[0]);
  return method==="eth_getBlockByNumber"&&params.length===2&&params[1]===false&&typeof params[0]==="string"&&
    (params[0]==="finalized"||/^0x(?:0|[1-9a-f][0-9a-f]{0,31})$/.test(params[0]));
}
export function makeReadOnlyRewardRpc(endpoint,{fetcher=fetch}={}){
  const url=parseReceiptEndpoint(endpoint);
  if(!url)throw Error("RECEIPT_RPC_UNAVAILABLE");
  let seq=0;
  return async(method,params)=>{
    if(!validRpc(method,params))throw Error("RECEIPT_RPC_METHOD");
    const id=++seq;
    try{
      const response=await fetcher(url.href,{
        method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},
        body:JSON.stringify({jsonrpc:"2.0",id,method,params}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(4500)
      });
      if(!response.ok||!response.body||Number(response.headers.get("content-length"))>maxBytes)throw Error();
      const reader=response.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
      let total=0,raw="";
      try{
        while(true){
          const {done,value}=await reader.read();
          if(done)break;
          total+=value.byteLength;
          if(total>maxBytes){await reader.cancel();throw Error();}
          raw+=decoder.decode(value,{stream:true});
        }
        raw+=decoder.decode();
      }finally{reader.releaseLock();}
      const result=JSON.parse(raw);
      if(!result||result.jsonrpc!=="2.0"||result.id!==id||result.error!==undefined||!Object.hasOwn(result,"result"))throw Error();
      return result.result;
    }catch{throw Error("RECEIPT_RPC_UNAVAILABLE");}
  };
}
export async function runSignedRewardReceipt(input,{db,admin,operationNonce,endpoint,fetcher}){
  const readRpc=makeReadOnlyRewardRpc(endpoint,{fetcher});
  let first=true;
  async function access(action,inviteeId,hash=null,block=null){
    // The initial read consumes the signed-session operation nonce. A later DB
    // action has its own nonce; the existing DB procedure checks the current role again.
    const nonce=first?operationNonce:crypto.randomUUID().replaceAll("-","");
    first=false;
    const {data,error}=await db.rpc("admin_referral_reward_intent",{
      p_admin:admin,p_action:action,p_invitee:inviteeId,p_payer:null,p_raw:null,p_block:block,p_tx:hash,
      p_nonce:nonce,p_issued_at:new Date().toISOString()
    });
    if(error)throw Error(errorCodes.has(error.message)?error.message:"RECEIPT_DB_UNAVAILABLE");
    return data;
  }
  return await verifyAndRecordReferralReceipt(input,{
    loadIntent:inviteeId=>access("view",inviteeId),
    recordVerified:({inviteeId,txHash,block})=>access("confirm_verified_receipt",inviteeId,txHash,block),
    readRpc
  });
}
