import assert from "node:assert/strict";
import {createIncomingMemberPreviewClient} from "./member-preview-client.mjs";
const site="https://staging.siduoprotocol.com", uuid="2e447ed2-4742-4fc0-9339-693b69e44178";
const hash=n=>"0x"+n.repeat(64);
let token="synthetic-member-session", calls=[];
const config={site,enabled:true,sessionToken:()=>token,publishableKey:"sb_publishable_fixture",
 fixtures:{correct:hash("6"),wrong:hash("9")},
 fetcher:async(url,init)=>{calls.push({url,init});return Response.json({data:{state:"pending"}});}};
assert.throws(()=>createIncomingMemberPreviewClient({...config,site:"https://siduoprotocol.com"}),/PREVIEW_ONLY/);
assert.throws(()=>createIncomingMemberPreviewClient({...config,enabled:false}),/PREVIEW_ONLY/);
assert.throws(()=>createIncomingMemberPreviewClient({...config,publishableKey:"sb_secret_invalid"}),/PREVIEW_CONFIG/);
const client=createIncomingMemberPreviewClient(config);
assert.throws(()=>client.reportFixture(uuid,hash("a")),/INVALID_INPUT/);
assert.throws(()=>client.reportFixture(uuid,"__proto__"),/INVALID_INPUT/);
assert.throws(()=>client.resume("no"),/INVALID_INPUT/);
token=null;
await assert.rejects(client.recent(),/MEMBER_SESSION_REQUIRED/);
assert.equal(calls.length,0);
token="synthetic-member-session";
assert.deepEqual(await client.reportFixture(uuid,"wrong"),{state:"pending"});
assert.match(calls[0].url,/vzqrbdgdbqfhunuthmiz\.supabase\.co\/functions\/v1\/wallet-shop-incoming-preview\/member$/);
assert.deepEqual(JSON.parse(calls[0].init.body),{operation:"report",id:uuid,hash:hash("9")});
assert.equal(calls[0].init.credentials,"omit");
assert.equal(calls[0].init.redirect,"error");
assert.equal(calls[0].init.headers["x-siduo-shop-session"],token);
const midChange=createIncomingMemberPreviewClient({...config,fetcher:async()=>({ok:true,json:async()=>{
 token="new-session";return {data:{state:"confirmed"}};
}})});
await assert.rejects(midChange.recent(),/MEMBER_SESSION_CHANGED/);
console.log("PASS member staging transport: allowlisted fixture requests, strict host, no request without session and stale result discarded");
