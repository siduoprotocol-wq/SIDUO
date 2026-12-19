import assert from "node:assert/strict";
import {createRewardPreviewBoundary} from "./reward-preview-boundary.mjs";
const origin="https://reward-payout-qa.siduo-staging.pages.dev",endpoint="https://vzqrbdgdbqfhunuthmiz.supabase.co";
const adminWallet="0x"+"1".repeat(40),memberWallet="0x"+"2".repeat(40);
const admin={origin,endpoint,scope:"reward-preview-admin",actor:adminWallet};
const member={origin,endpoint,scope:"reward-preview-member",actor:memberWallet};
let calls=[],auth=0;
const make=(changes={})=>createRewardPreviewBoundary({endpoint,enabled:"enabled",adminWallet,memberWallet,
 validateSession:async token=>{auth++;return token.startsWith("admin")?admin:member;},
 dispatch:async x=>{calls.push(x);return {status:200,payload:{ok:true}};},...changes});
const req=(action,opts={})=>new Request("https://edge.example/reward-preview",{
 method:"POST",headers:{Origin:origin,"Content-Type":"application/json",Authorization:"Bearer admin-session-for-test"},
 body:JSON.stringify({action}),...opts});
const run=(action,opts,settings)=>make(settings)(req(action,opts));
for(const bad of ["https://siduoprotocol.com","https://staging.siduoprotocol.com","https://same.pages.dev",origin+".evil.test"]){
 const r=await run("admin_snapshot",{headers:{Origin:bad}});assert.equal(r.status,403);assert.equal(r.headers.get("Access-Control-Allow-Origin"),null);
}
assert.equal((await run("admin_snapshot",{}, {endpoint:"https://iboscmmfdiqrmahbeeqg.supabase.co"})).status,403);
assert.equal((await run("admin_snapshot",{}, {enabled:"off"})).status,503);
const preflight=await run(null,{method:"OPTIONS",body:undefined});
assert.equal(preflight.status,204);
assert.equal(preflight.headers.get("Access-Control-Allow-Origin"),origin);
assert.equal((await run("admin_snapshot",{headers:{Origin:origin,"Content-Type":"application/json"}})).status,401);
assert.equal((await run("admin_snapshot",{body:JSON.stringify({action:"admin_snapshot",actor:adminWallet})})).status,400);
assert.equal((await run("admin_snapshot",{body:JSON.stringify({action:"admin_snapshot",input:"a".repeat(5000)})})).status,413);
assert.equal(auth,0); assert.equal(calls.length,0);
assert.equal((await run("member_snapshot")).status,401);
assert.equal((await run("admin_snapshot",{}, {validateSession:async()=>({...admin,scope:"ordinary-staging-admin"})})).status,401);
assert.equal((await run("admin_snapshot",{}, {validateSession:async()=>({...admin,actor:memberWallet})})).status,401);
assert.equal((await run("handoff")).status,503);
assert.equal((await run("receipt")).status,503);
assert.equal(calls.length,0);
assert.equal((await run("admin_snapshot")).status,200);
assert.equal(calls[0].actor,adminWallet);
assert.equal((await run("member_snapshot",{headers:{Origin:origin,"Content-Type":"application/json",Authorization:"Bearer member-session-for-test"}})).status,200);
assert.equal(calls[1].actor,memberWallet);
assert.equal((await run("handoff",{}, {writesEnabled:"enabled"})).status,200);
console.log("PASS: exact preview and test database, separated signed-session scopes, writes off by default");
