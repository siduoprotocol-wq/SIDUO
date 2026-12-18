import {createAdminSessions} from "../../functions/wallet-shop/admin-session.mjs";
import {createIncomingPreviewApi} from "./incoming-preview-api.mjs";
import {createIncomingPreviewAdmission} from "./preview-admission.mjs";

const project="https://vzqrbdgdbqfhunuthmiz.supabase.co";
const origin="https://staging.siduoprotocol.com";
const addr=c=>"0x"+c.repeat(40), tx=c=>"0x"+c.repeat(64);
const destinations=[addr("4"),addr("5")];
const correct=tx("6"),wrong=tx("9"),blockHash=tx("7");
const wallet=/^0x[0-9a-f]{40}$/;
const token="0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f";
const topic=x=>"0x"+x.slice(2).padStart(64,"0");
const funcs=new Set(["incoming_so_admin_receipts","incoming_so_destination_request",
 "incoming_so_instruction_request","incoming_so_preview_admit","incoming_so_record_verified"]);
const closed=()=>new Response(null,{status:403});
const invalid={error:{message:"INCOMING_RECIPIENT_INVALID"}};

function allowedActor(a){
 return typeof a==="string"&&wallet.test(a)&&![addr("0"),addr("4"),addr("5"),addr("8")].includes(a);
}
export function isHostedPreviewEnabled({supabaseUrl,mode,member,admin}={}){
 return supabaseUrl===project&&mode==="fixture-only"&&allowedActor(member)&&allowedActor(admin)&&member!==admin;
}

export async function createHostedIncomingPreview(config={}){
 if(!isHostedPreviewEnabled(config)||typeof config.rpc!=="function"||typeof config.recover!=="function")return closed;
 const {member,admin,memberSecret,adminSecret,now=Date.now}=config;
 const [ms,as]=await Promise.all([
  createAdminSessions(memberSecret,origin,project,now,"member"),
  createAdminSessions(adminSecret,origin,project,now,"admin")
 ]);
 if(!ms||!as)return closed;
 const restrict=(codec,actor)=>({verify:async value=>{
  const session=await codec.verify(value);
  return session?.actor===actor?session:null;
 }});
 const memberSessions=restrict(ms,member),adminSessions=restrict(as,admin);
 return async req=>{
  // A fixture is resolved from the session-bound instruction in this request.
  // No outbound chain call, wallet signing key or transfer code exists here.
  let fixture;
  const allowFixtureHash=h=>h===correct||h===wrong;
  const rpc=async(name,p)=>{
   if(!funcs.has(name))throw Error("UNEXPECTED_RPC");
   if(name==="incoming_so_destination_request"&&p.p_op==="incoming_destination_admin_set"&&
      p.p_args[0]!==null&&!destinations.includes(p.p_args[0]))return invalid;
   if(name==="incoming_so_record_verified"&&
      (!fixture||fixture.hash!==correct||p.p_hash!==correct||p.p_sender!==member||
       p.p_recipient!==destinations[0]||p.p_revision!==fixture.revision))return invalid;
   const result=await config.rpc(name,p);
   if(name==="incoming_so_instruction_request"&&p.p_op==="report"&&!result?.error){
    const i=result?.data;
    const at=Math.floor(Date.parse(i?.issued_at)/1000);
    if(i?.sender===member&&i?.id===p.p_key&&destinations.includes(i.recipient)&&
       Number.isSafeInteger(at)&&at>0&&allowFixtureHash(p.p_hash))
     fixture={at,hash:p.p_hash,revision:i.destination_revision};
   }
   if(name==="incoming_so_admin_receipts"&&!result?.error&&Array.isArray(result?.data)){
    return {data:result.data.filter(row=>row?.tx_hash===correct&&row.sender===member&&row.recipient===destinations[0])};
   }
   return result;
  };
  const readRpc=async(method,args)=>{
   if(!fixture)throw Error("NO_FIXTURE");
   if(method==="eth_chainId")return "0x38";
   if(method==="eth_getBlockByNumber"){
    if(args[0]==="finalized")return {number:"0x11",hash:tx("8")};
    if(args[0]==="0x10")return {number:"0x10",hash:blockHash,timestamp:"0x"+fixture.at.toString(16)};
   }
   if(method==="eth_getTransactionReceipt"&&args[0]===fixture.hash){
    const recipient=fixture.hash===correct?destinations[0]:addr("8");
    return {transactionHash:fixture.hash,blockHash,blockNumber:"0x10",status:"0x1",logs:[{
     address:token,topics:["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
     topic(member),topic(recipient)],data:"0x"+(2n*10n**18n).toString(16).padStart(64,"0"),
     logIndex:"0x0",transactionHash:fixture.hash,blockHash}]};
   }
   throw Error("UNEXPECTED_FIXTURE_METHOD");
  };
  const url=new URL(req.url);
  // The gateway may pass through the full path or strip /functions/v1.
  if(["/wallet-shop-incoming-preview","/wallet-shop-incoming-preview/member"].includes(url.pathname)){
   url.pathname="/functions/v1"+url.pathname;
   req=new Request(url,req);
  }
  return createIncomingPreviewApi({supabaseUrl:project,enabled:true,memberSessions,adminSessions,
   rpc,readRpc,recover:config.recover,allowFixtureHash,checkAdmission:createIncomingPreviewAdmission({rpc})})(req);
 };
}
