import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
const origin="https://staging.siduoprotocol.com",endpoint="https://example.supabase.co";
const who="0x"+"1".repeat(40),member="0x"+"3".repeat(40),ordinary="0x"+"2".repeat(40),id="11111111-1111-4111-8111-111111111111";
const opts={allowedOrigins:new Set([origin]),headers:()=>({}),readInput:r=>r.json(),reply:(d,s)=>Response.json(d,{status:s})};
const mockDeno={env:{get:k=>({SUPABASE_URL:endpoint,SUPABASE_SERVICE_ROLE_KEY:"test",MEMBER_SESSION_SECRET:"stub"})[k]}};
function load(path,name,deps){
 const input=readFileSync(new URL(path,import.meta.url),"utf8").replace(/^import .*$/gm,"").replace("export async function","async function");
 return new Function(...Object.keys(deps),stripTypeScriptTypes(input)+";return "+name)(...Object.values(deps));
}
let calls=[];
const rpc=async(name,p)=>{
 calls.push([name,p]);
 if(name==="member_announcements_feed")return p.p_member===member?{data:[]}:{error:{message:"MEMBER_REQUIRED"}};
 assert.equal(name,"admin_member_announcements");
 return p.p_actor===who?{data:[]}:{error:{message:"SUPER_ADMIN_REQUIRED"}};
};
const admin=load("../super-admin-wallets/wallet-admin/handler.ts","handleAdmin",{...opts,Deno:mockDeno,createClient:()=>({rpc}),
 recoverMessageAddress:async({message})=>{assert.match(message,/Action: announcement_list/);return who;},
 createReviewSessions:async()=>({verify:async token=>token==="super"?{actor:who}:token==="ordinary"?{actor:ordinary}:null,issue:async()=>({token:"session"})}),readMemberSo:null});
const memberHandler=load("../member-workspace/wallet-member/handler.ts","handleMember",{...opts,Deno:mockDeno,createClient:()=>({rpc}),
  recoverMessageAddress:null,jwtVerify:async token=>{if(token==="no")throw Error();return{payload:{scope:"self:registration",sub:token==="valid"?member:ordinary}};},
  SignJWT:null,loginMessage:null,memberSecret:()=>Buffer.alloc(32),readMemberSo:null});
const req=(h,body,host=origin)=>h(new Request(origin,{method:"POST",headers:{origin:host},body:JSON.stringify(body)}));
const nonce="e".repeat(32);
assert.equal((await req(admin,{admin:who,action:"announcement_list",id:null,applicant:null,nonce,issued:new Date().toISOString(),signature:"0x"+"a".repeat(130),start_session:true})).status,200);
const edit={admin:who,action:"announcement_save",id:null,applicant:null,session:"super",operation_nonce:nonce,announcement:{id:null,revision:null,title:"标题",content:"正文\n第二行"}};
assert.equal((await req(admin,edit,"https://wrong.example")).status,403);
assert.equal((await req(admin,{...edit,session:"wrong"})).status,401);
assert.equal((await req(admin,{...edit,session:"ordinary",admin:ordinary})).status,403);
assert.equal((await req(admin,{...edit,announcement:{...edit.announcement,title:"a".repeat(121)}})).status,400);
assert.equal((await req(admin,edit)).status,200);
assert.equal(calls.at(-1)[1].p_content,"正文\n第二行");
const publish={...edit,action:"announcement_publish",announcement:{id,revision:1}};
assert.equal((await req(admin,{...publish,announcement:{id,revision:1,title:"other"}})).status,400);
assert.equal((await req(admin,publish)).status,200);
assert.equal((await req(memberHandler,{action:"member_announcements",session:"no"})).status,401);
assert.equal((await req(memberHandler,{action:"member_announcements",session:"valid",wallet:ordinary})).status,400);
assert.equal((await req(memberHandler,{action:"member_announcements",session:"unapproved"})).status,403);
assert.deepEqual(await (await req(memberHandler,{action:"member_announcements",session:"valid"})).json(),{announcements:[]});
assert.equal(calls.at(-1)[1].p_member,member);
console.log("OK: scoped admin session and claim-bound member feed through Edge handlers");
