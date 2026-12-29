"""Exact add-only patch for the two observed production V3 Worker sources.
Input is the original editor export, not credentials. No deployment from this script.
"""
import pathlib,sys
src=pathlib.Path(sys.argv[1]).read_text()
out=pathlib.Path(sys.argv[2])
role=sys.argv[3]
assert role in ('operator','attester')
assert f'var {role}_worker_entry_default = buildWorker("{role}");' in src
assert all(x not in src for x in ['MIXED_RUNTIME_ACTIVE','v4runInSharedJournal','async mixedProcess'])
def once(old,new):
 global src
 assert src.count(old)==1, f'anchor mismatch {old[:80]}'
 src=src.replace(old,new,1)
module=pathlib.Path(__file__).with_name('mixed-worker-runtime-v4.mjs').read_text()
module=module.replace("import {keccak256,parseTransaction,recoverTransactionAddress} from 'viem';\n",'',1).replace('export async function ','async function ').replace('export function ','function ')
# Declare before existing class construction, after existing viem and role/outbox functions.
prefix='''// SIDUO V4 closed integration. Existing ordinary worker paths remain unchanged.
const MIXED_RUNTIME_ACTIVE=false;
const v4workerActive=(role,env)=>MIXED_RUNTIME_ACTIVE&&PILOT.enabled&&roleValid(role,env)&&env.GENERAL_ENABLED==="true"&&env.ENABLED==="true"&&env.MIXED_REWARD_ENABLED==="true";
if(MIXED_RUNTIME_ACTIVE) roles.operator.add("payApproved");
'''
once('var MallExecutionJournal = class extends DurableObject {', prefix+module+'\nvar MallExecutionJournal = class extends DurableObject {')
once('  async reconcile({ role, job }) {','''  async mixedProcess({role,job}) {
    const env=this.env;
    if(!v4workerActive(role,env))return {state:"closed",txHash:null};
    const nodes=fixedReadNodes(fetch,{role,secret:env.MALL_V3_TRANSPORT});
    return v4runInSharedJournal({active:true,job,role,identity:identities[role],outbox:this.outbox,
      gate:body=>v4callGate({secret:env.MALL_V3_TRANSPORT,role,body}),
      openExistingAccount:async()=>{const key2=env.IDENTITY_KEY;if(!/^0x[0-9a-f]{64}$/.test(key2??""))throw Error("closed");return privateKeyToAccount(key2)},
      relay:exactRelay,reconcile:({p,txHash,outbox})=>reconcileExact({p,txHash,nodes,outbox}),
      canRelayOriginal:(p,hash)=>v4canRetryOriginal(p,hash,nodes)});
  }
  async reconcile({ role, job }) {''')
once('    if (new URL(req.url).pathname === "/closed-health") return health.fetch(req, env);','''    if (new URL(req.url).pathname === "/closed-health") return health.fetch(req, env);
    if (new URL(req.url).pathname === "/mixed-v4") {
      const h=v4makeHttp({active:v4workerActive(role,env),role,secret:env.MALL_V3_TRANSPORT,identity:identities[role],roleAllowed:roleValid(role,env),
        callObject:async job=>{const ns=env.MALL_EXECUTION_JOURNAL;if(!ns)throw Error("closed");return ns.get(ns.idFromName("SIDUO:MALL:EXECUTION:3:"+role+":"+identities[role])).mixedProcess({role,job})}});
      return h(req);
    }''')
if role=='attester':
 once('    if (!r.ok) throw Error("order observation unavailable");','''    if (!r.ok) throw Error("order observation unavailable");
    // The V4 observer obtains the SAME existing database round lease after V3 releases it.
    if(v4workerActive(role,env)){
      try{const v4=await fetch("https://iboscmmfdiqrmahbeeqg.supabase.co/functions/v1/wallet-mall-v4-reward-observer-closed",{method:"POST",headers:await signedHeaders(env.MALL_V3_OBSERVER,"observer","observe_v4"),redirect:"error",signal:AbortSignal.timeout(55e3)});if(!v4.ok)console.warn("V4_OBSERVER_PENDING");}catch{console.warn("V4_OBSERVER_PENDING")}
    }''')
assert src.count('const MIXED_RUNTIME_ACTIVE=false;')==1
out.write_text(src)
