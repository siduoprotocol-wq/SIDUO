import postgres from 'npm:postgres@3.4.7';
import {setupV4Rpc,setupSession,origin,SO_ROUTE,readNodes,closedReply,closedUiGuard} from './edge-v4-runtime.mjs';
import {prepareMixedRefundReview} from './mixed-refund-review-v4.mjs';
import {v3Codec,ordinaryValidate,manifestDigest,verifyLifecycle} from './existing-observer-v47-core.mjs';
import {makeAllowanceReviewHandler} from './allowance-review-handler.mjs';
const ACTIVE=false;
const pins=Object.freeze({...SO_ROUTE,contract:'0x0a87efb221d17d10ce9f081be97017683f898c9b',source:'0xf46a2d1fc31d72607b1bb8463e2d6ca7da3d7fb0',contractCodeHash:'0x0a4045a7a24d22655d0b8ddbc14d005f8537de31f1f7d7138871998ce4fcfcad'});
async function boot(){try{
 const getEnv=(n)=>Deno.env.get(n),verifySession=await setupSession({role:'reviewer',getEnv}),rpc=setupV4Rpc({role:'reviewer',getEnv,postgres});
 const handler=makeAllowanceReviewHandler({origin,enabled:true,verifySession,rpc,nodes:readNodes(),pins,prepareRefund:async({ctx,actor,nodes})=>{if(!ACTIVE)throw Error('closed');return prepareMixedRefundReview({ctx,actor,nodes,route:SO_ROUTE,now:Math.floor(Date.now()/1000),codec:v3Codec,ordinaryValidate,manifestDigest,verifyLifecycle})}});
 return ACTIVE?handler:closedUiGuard(handler,{ops:['list']});
}catch{return ()=>closedReply()}}
Deno.serve(await boot());
