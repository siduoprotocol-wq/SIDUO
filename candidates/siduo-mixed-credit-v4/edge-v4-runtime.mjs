// Deployment adapter: real existing scoped DB connections, no secret export.
// Hard-disabled writes independently of formal database gates until all services are installed and approved.
import {createAdminSessions2} from './existing-member-session.mjs';
import {makeScopedV4Rpc} from './scoped-rpc-v4.mjs';
export const endpoint='https://iboscmmfdiqrmahbeeqg.supabase.co',origin='https://siduoprotocol.com',ref='iboscmmfdiqrmahbeeqg';
export const SO_ROUTE=Object.freeze({verified:true,enabled:false,chain:56,asset:'SO',registry:'0x5f39e24f5be26f9f953c5e0828fe040d3663428f',token:'0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f',routeRevision:'1',operator:'0x47cd4b0cec0cda3e1581f87900d9091e2f9720ad',attester:'0xbe70ecc9d02177d6de945c299751cfb2296a5893',reviewer:'0x6d9b70a001ea401a804d815cdd0aa2eb90775152',quoteSigner:'0xbb0331207f67f4114d3e7d2c72b28fd70bc8cd32',treasury:'0x6029bf3c9beef827d7195bb9c11ce8c93eeb35eb',registryCodeHash:'0x8218cb90ac5263df615b43b714bf0cc612dc810d593c6538372160948ccafef4',tokenCodeHash:'0xf12ce2ecc4ab4b3ac120d46feca6529c95c7a6671391e5b3e2e9acafe37cadbf',maxOrderRaw:'1000000000000000000000'});
const roles=['member','reviewer','quote','observer','operator'];
const names=Object.freeze(Object.fromEntries(roles.map(r=>[r,'SIDUO_MALL_V3_'+r.toUpperCase()+'_DB_URL_3DB480094717C9E4CC53619F6F767049'])));
export function setupV4Rpc({role,getEnv,postgres}){
 if(!roles.includes(role)||getEnv('SUPABASE_URL')!==endpoint)throw Error('closed');
 const u=new URL(getEnv(names[role])??'');
 const login='siduo_mall_'+role+'_login_v3';
 const user=decodeURIComponent(u.username),pool=u.hostname==='aws-1-ap-southeast-1.pooler.supabase.com'&&user===login+'.'+ref,direct=role==='member'&&u.hostname==='db.'+ref+'.supabase.co'&&user===login;
 if(!['postgres:','postgresql:'].includes(u.protocol)||!(direct||pool)||!(role==='member'?['','5432','6543'].includes(u.port):u.port==='6543')||u.pathname!=='/postgres'||!u.password||u.search||u.hash)throw Error('closed');
 const sql=postgres(u.toString(),{ssl:{rejectUnauthorized:true},prepare:false,max:1,connect_timeout:5,idle_timeout:15});
 return makeScopedV4Rpc({role,sql});
}
export async function setupSession({role,getEnv}){
 if(!['member','reviewer'].includes(role)||getEnv('SUPABASE_URL')!==endpoint)throw Error('closed');
 const scope=role==='member'?'member':'admin';
 const secret=getEnv(role==='member'?'SIDUO_SHOP_MEMBER_SESSION_SECRET':'SIDUO_SHOP_ADMIN_SESSION_SECRET')??getEnv('MEMBER_SESSION_SECRET');
 const session=await createAdminSessions2(secret,origin,endpoint,Date.now,scope);if(!session)throw Error('closed');return session.verify;
}
export const readNodes=()=>['https://bsc-dataseed.bnbchain.org','https://bnb-mainnet.g.alchemy.com/public'].map(url=>({provider:new URL(url).hostname,request:async(method,params)=>{
 if(!['eth_chainId','eth_getBlockByNumber','eth_getBlockByHash','eth_getTransactionByHash','eth_getTransactionReceipt','eth_getCode','eth_call','eth_getTransactionCount','eth_estimateGas','eth_gasPrice'].includes(method)||!Array.isArray(params))throw Error('read-only');
 const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('RPC HTTP');const j=await r.json();if(j.id!==1||j.error||!Object.hasOwn(j,'result')){const e=Error('RPC rejected');if(typeof j.error?.code==='number')e.code=j.error.code;throw e;}return j.result;
}}));
export const closedReply=(code=503)=>Response.json({status:'closed',enabled:false,paymentAllowed:false,executionAllowed:false},{status:code,headers:{'Cache-Control':'no-store','Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'apikey, content-type, x-siduo-shop-session',Vary:'Origin'}});
// No read-only endpoint can accidentally dispatch a mutating operation, even if an unrelated gate changes.
export function closedUiGuard(handler,{ops,legacy=null}){
 return async req=>{
  if(req.headers.get('origin')!==origin)return closedReply(403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'apikey, content-type, x-siduo-shop-session',Vary:'Origin'}});
  if(req.method!=='POST'||req.headers.get('content-type')?.split(';')[0]!=='application/json')return closedReply(400);
  const r=req.body?.getReader();if(!r)return closedReply(400);
  let size=0,s='',d=new TextDecoder('utf-8',{fatal:true});
  try{while(true){const x=await r.read();if(x.done)break;size+=x.value.length;if(size>4096){await r.cancel();return closedReply(400)}s+=d.decode(x.value,{stream:true})}s+=d.decode();const b=JSON.parse(s);
   const replay=new Request(req.url,{method:'POST',headers:req.headers,body:s});
   if(legacy&&!req.headers.has('x-siduo-shop-session')&&typeof b?.session==='string'&&['status','order','preview'].includes(b.op))return legacy(replay);
   if(!b||!ops.includes(b.op)||Object.keys(b).length!==1)return closedReply(410);
   return handler(replay);
  }catch{return closedReply(400)}finally{r.releaseLock()}
 };
}
