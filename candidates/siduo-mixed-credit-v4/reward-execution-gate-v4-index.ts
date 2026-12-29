import postgres from 'npm:postgres@3.4.7';
import {setupV4Rpc,endpoint,SO_ROUTE,readNodes} from './edge-v4-runtime.mjs';
import {v3Codec,ordinaryValidate,manifestDigest,compiledVerify,compiledVault,verifyLifecycle,preflight} from './existing-observer-v47-core.mjs';
import {prepareMixedStageCandidate} from './mixed-stage-plan-v4.mjs';
import {prepareOriginalSubsidy} from './mixed-observer-round-v4.mjs';
import {makeGateAuth,makeExecutionGate} from './execution-gate-v4.mjs';
const ACTIVE=false;
async function boot(){try{
 const getEnv=n=>Deno.env.get(n),nodes=readNodes(),route={...SO_ROUTE,enabled:ACTIVE},
 a=getEnv('SIDUO_MALL_V3_OPERATOR_TRANSPORT_41D56A9744FA8801F300DA11F03DC3E2'),b=getEnv('SIDUO_MALL_V3_ATTESTER_TRANSPORT_41D56A9744FA8801F300DA11F03DC3E2');
 if(getEnv('SUPABASE_URL')!==endpoint||!a||!b||a===b)throw Error('closed');
 const authByRole={operator:await makeGateAuth(a),attester:await makeGateAuth(b)},rpcByRole={operator:setupV4Rpc({role:'operator',getEnv,postgres}),attester:setupV4Rpc({role:'observer',getEnv,postgres})};
 const verifyExactPlan=async({role,kind,orderId,context,requested})=>{
  if(!ACTIVE||requested?.orderId!==orderId||context.executionAllowed!==false||requested.role!==role)throw Error('closed');
  const now=Math.floor(Date.now()/1000);
  const p=kind==='subsidy'?await prepareOriginalSubsidy({x:context,nodes,now}):await prepareMixedStageCandidate({ctx:context,kind,role,route,nodes,now,codec:v3Codec,ordinaryValidate,manifestDigest,verifyLifecycle,preflight});
  if(!p||p.orderId!==orderId||['method','role','from','to','data','dataHash','nonce','chainId','value'].some(k=>p[k]!==requested[k]))throw Error('mismatch');
  // Fresh exact preflight determines final fee and durable transaction; caller never supplies payout amount.
  return p;
 };
 return makeExecutionGate({enabled:ACTIVE,authByRole,rpcByRole,verifyExactPlan});
}catch{return ()=>Response.json({status:'closed',executionAllowed:false,paymentAllowed:false},{status:503,headers:{'Cache-Control':'no-store'}})}}
Deno.serve(await boot());
