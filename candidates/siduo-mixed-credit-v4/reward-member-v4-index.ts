import postgres from 'npm:postgres@3.4.7';
import {setupV4Rpc,setupSession,origin,SO_ROUTE,readNodes,closedReply,closedUiGuard} from './edge-v4-runtime.mjs';
import {createRewardMemberClosedHandler} from './reward-member-closed-handler.mjs';
import {makeRewardMemberV4Controller} from './reward-member-v4-controller.mjs';
import {mixedQuoteAuth,makeMixedQuoteClient} from './mixed-quote-transport-v4.mjs';
import {collectMixedWalletState,buildMixedWalletAction} from './mixed-wallet-plan-v4.mjs';
const ACTIVE=false;
async function boot(){
 try{
  const getEnv=(n)=>Deno.env.get(n),verifyMember=await setupSession({role:'member',getEnv}),rpc=setupV4Rpc({role:'member',getEnv,postgres});
  const nodes=readNodes(),route=SO_ROUTE;
  const handler=makeRewardMemberV4Controller({origin,enabled:true,verifyMember,rpc,readOrdinaryGate:a=>rpc('member_gate_status_v3',[a]),wakeQuote:async orderId=>{if(!ACTIVE)throw Error('closed');const auth=await mixedQuoteAuth(getEnv('SIDUO_MALL_V3_MEMBER_QUOTE_TRANSPORT_41D56A9744FA8801F300DA11F03DC3E2'));return makeMixedQuoteClient({endpoint:'https://iboscmmfdiqrmahbeeqg.supabase.co/functions/v1/wallet-mall-v4-quote-closed',auth})(orderId)},walletAction:async({ctx,actor,action})=>{const now=Math.floor(Date.now()/1000);const state=await collectMixedWalletState({ctx,actor,route,nodes,now});return buildMixedWalletAction({ctx,actor,route,action,state,now})}});
  const legacy=createRewardMemberClosedHandler({origin,verifyMember,rpc});
  // Read-only even with future DB gate changes. Never reserve or return a spend plan during installation.
  const safe=async(req)=>{const checked=await handler(req);if(!checked.ok)return checked;const b=await checked.json();if(b.enabled===true||b.status==='available')return closedReply();return Response.json(b,{status:checked.status,headers:checked.headers})};
  return ACTIVE?handler:closedUiGuard(safe,{ops:['status','orders'],legacy});
 }catch{return ()=>closedReply()}
}
Deno.serve(await boot());
