import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";

test("admin lists redacted invites and signs a revoke tied to one invite",async()=>{
 const origin="https://staging.siduoprotocol.com",endpoint="https://test.invalid";
 const wallet="0x"+"a".repeat(40),target="5b7a4a21-3825-4f37-8afa-deb3dd1a28b1";
 const nodes=new Map(), node=()=>({children:[],close(){},showModal(){},
  append(...n){this.children.push(...n);},replaceChildren(){this.children=[];},remove(){this.removed=true;}});
 const el=name=>{if(!nodes.has(name))nodes.set(name,node());return nodes.get(name);};
 const fetchSrc=path=>readFile(new URL(path,import.meta.url),"utf8");
 let signed="",lastAction="",lastBody;
 const stub={
  createClient:()=>({rpc:async(name,args)=>{
   assert.equal(name,"manage_member_invites");
   lastAction=args.p_action;
   if(lastAction==="invite_list"){
    assert.equal(args.p_invite_id,null);
    return {data:[{id:target,state:"unused",created_at:new Date().toISOString(),expires_at:new Date(Date.now()+10000).toISOString(),revocable:true}]};
   }
   assert.equal(args.p_invite_id,target);
   return {data:{id:target,state:"revoked"}};
  }}),
  recoverMessageAddress:async({message})=>signed===message?wallet:"0x"+"b".repeat(40),
  allowedOrigins:new Set([origin]),headers:()=>({}),readInput:r=>r.json(),
  reply:(d,status)=>Response.json(d,{status}),Deno:{env:{get:k=>k==="SUPABASE_URL"?endpoint:"synthetic-key"}},
 };
 const edge=stripTypeScriptTypes(await fetchSrc("../supabase/functions/wallet-admin/handler.ts"))
  .replace(/^import [^\n]+\n/gm,"").replace("export async function handleAdmin","async function handleAdmin");
 const {handleAdmin}=vm.runInNewContext(edge+"\n({handleAdmin});",{...stub,Response,URL,crypto,TextEncoder});
 const context={document:{getElementById:el,createElement:node},window:{addEventListener(){},ethereum:{on(){},removeListener(){},async request({method,params}){
  if(method==="eth_chainId")return "0x38";
  if(method==="personal_sign"){signed=Buffer.from(params[0].slice(2),"hex").toString("utf8");return "0x"+"1".repeat(130);}
  return [wallet];
 }}},location:{origin},URL,TextEncoder,crypto,AbortSignal,clearTimeout(){},setTimeout(){},
 fetch:async(url,opt)=>{lastBody=JSON.parse(opt.body);return handleAdmin(new Request(url,{...opt,headers:{...opt.headers,Origin:origin}}));}
 };
 const js=(await fetchSrc("../portal/admin/admin.js")).replace("const config = null;",`const config = {endpoint:${JSON.stringify(endpoint)},publishableKey:"mock"};`);
 vm.runInNewContext(js,context);
 await el("invite-ledger").onclick();
 assert.equal(lastAction,"invite_list");
 const card=el("invite-list").children[0];
 assert.ok(card.children[0].textContent.includes(target.slice(-8)));
 card.children[2].onclick();
 assert.equal(el("identity").textContent,target);
 el("sign").onclick();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(lastAction,"invite_revoke");
 assert.ok(signed.includes("Invite ID: "+target));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(card.removed,true);
 const altered=await handleAdmin(new Request(endpoint,{method:"POST",headers:{Origin:origin},body:JSON.stringify({...lastBody,id:"5b7a4a21-3825-4f37-8afa-deb3dd1a28b2"})}));
 assert.equal(altered.status,401);
});
