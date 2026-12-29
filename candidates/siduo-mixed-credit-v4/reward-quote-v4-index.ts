// Closed successor. No signer invocation or order creation when installed.
import postgres from 'npm:postgres@3.4.7';
import {keccak256,toHex,encodeAbiParameters,hashTypedData,recoverTypedDataAddress,encodeFunctionData} from 'npm:viem@2.58.15';
import {setupV4Rpc,endpoint,SO_ROUTE} from './edge-v4-runtime.mjs';
import {canonicalTerms} from './existing-canonical-terms-v3.mjs';
import {signerAuth,buildSignerClient} from './existing-signer-transport-v3.mjs';
import {mixedQuoteAuth,makeMixedQuoteEndpoint} from './mixed-quote-transport-v4.mjs';
import {issueMixedPermitCandidate} from './quote-worker-v4.mjs';
const ACTIVE=false,clock=()=>Math.floor(Date.now()/1000);
async function boot(){try{
 const getEnv=(n)=>Deno.env.get(n),rpc=setupV4Rpc({role:'quote',getEnv,postgres});
 const a=getEnv('SIDUO_MALL_V3_MEMBER_QUOTE_TRANSPORT_41D56A9744FA8801F300DA11F03DC3E2'),b=getEnv('SIDUO_MALL_V3_QUOTE_TRANSPORT_41D56A9744FA8801F300DA11F03DC3E2');
 if(!a||!b||a===b)throw Error('closed');
 const auth=await mixedQuoteAuth(a),signAuth=await signerAuth(b);if(!signAuth)throw Error('closed');
 const signTyped=buildSignerClient({endpoint:'https://siduo-mall-quote-v3-closed.siduoprotocol.workers.dev/sign',auth:signAuth});
 const route={...SO_ROUTE,enabled:ACTIVE};
 const codec={keccak256,toHex,encodeAbiParameters,hashTypedData,recoverTypedDataAddress,encodeFunctionData};
 return makeMixedQuoteEndpoint({active:ACTIVE,auth,issue:orderId=>issueMixedPermitCandidate({orderId,enabled:ACTIVE,authorizeInternal:async oid=>oid===orderId,rpc,route,codec,ordinaryValidate:canonicalTerms,clock,randomUUID:()=>crypto.randomUUID(),signTyped})});
}catch{return ()=>Response.json({status:'closed',paymentAllowed:false,executionAllowed:false},{status:503,headers:{'Cache-Control':'no-store'}})}}
Deno.serve(await boot());
