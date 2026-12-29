import postgres from 'npm:postgres@3.4.7';
import {setupV4Rpc,endpoint,SO_ROUTE,readNodes} from './edge-v4-runtime.mjs';
import {v3Codec,ordinaryValidate,manifestDigest,compiledVerify,compiledVault,verifyLifecycle,preflight,authorizeObserver,runUnderSharedObserverLease} from './existing-observer-v47-core.mjs';
import {mixedObserverRound} from './mixed-observer-round-v4.mjs';
const ACTIVE=false;
const response=(status,value)=>Response.json({...value,paymentAllowed:false,executionAllowed:false},{status,headers:{'Cache-Control':'no-store'}});
const config=Object.freeze({...SO_ROUTE,chain:56,revision:'1',contract:'0x0a87efb221d17d10ce9f081be97017683f898c9b',source:'0xf46a2d1fc31d72607b1bb8463e2d6ca7da3d7fb0',contractCodeHash:'0x0a4045a7a24d22655d0b8ddbc14d005f8537de31f1f7d7138871998ce4fcfcad',executionAllowed:false});
async function boot(){
 if(Deno.env.get('SUPABASE_URL')!==endpoint)return ()=>response(503,{status:'closed'});
 const secret=Deno.env.get('SIDUO_MALL_V3_OBSERVER_TRANSPORT_41D56A9744FA8801F300DA11F03DC3E2');
 return async(req)=>{
  if(!await authorizeObserver(req,secret))return response(403,{status:'denied'});
  if(!ACTIVE)return response(410,{status:'closed'});
  // Future activation requires the exact shared journal transport. No fallback signer or execution.
  const getEnv=(n)=>Deno.env.get(n);
  const rpc=setupV4Rpc({role:'observer',getEnv,postgres}),operatorRpc=setupV4Rpc({role:'operator',getEnv,postgres});
  const route={...SO_ROUTE,enabled:ACTIVE};
  // No dispatch route until the worker's durable shared journal is integrated.
  const dispatch=async()=>{throw Error('shared journal integration pending')};
  return runUnderSharedObserverLease(async()=>response(200,await mixedObserverRound({enabled:ACTIVE,rpc,operatorRpc,config,route,nodes:readNodes(),codec:v3Codec,ordinaryValidate,manifestDigest,verifyLifecycle,compiledVerify,compiledVault,preflight,dispatch})));
 };
}
Deno.serve(await boot());
