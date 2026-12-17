import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { stripTypeScriptTypes } from 'node:module';
const origin="https://staging.siduoprotocol.com", endpoint="https://test-backend.invalid", wallet="0x"+"a".repeat(40);
let signedText='', rpcCalled=0;
globalThis.stub={
 createClient:()=>({rpc:async(name,args)=>{
  rpcCalled++;
  assert.equal(name,'issue_member_invite');
  assert.match(args.p_code_hash,/^[a-f0-9]{64}$/);
  globalThis.stub.digest=args.p_code_hash;
  return {data:{expiresAt:new Date(Date.now()+3600000).toISOString()}};
 }}),
 recoverMessageAddress:async({message})=>message===signedText?wallet:'0x'+'b'.repeat(40),
 allowedOrigins:new Set([origin]), headers:()=>({}),
 readInput:(r)=>r.json(),
 reply:(data,status)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
};
globalThis.Deno={env:{get:k=>k==='SUPABASE_URL'?endpoint:'synthetic-local-key'}};
const raw=stripTypeScriptTypes(fs.readFileSync(new URL('../supabase/functions/wallet-admin/handler.ts', import.meta.url),'utf8'));
const script=raw.replace(/^import [^\n]+\n/gm,'');
const {handleAdmin}=await import('data:text/javascript;base64,'+Buffer.from('const {createClient,recoverMessageAddress,allowedOrigins,headers,readInput,reply}=globalThis.stub;\n'+script).toString('base64'));
const nodes=new Map();
const node=id=>{if(!nodes.has(id))nodes.set(id,{close(){},replaceChildren(){}});return nodes.get(id);};
let sent;
const context={document:{getElementById:node},window:{addEventListener(){},ethereum:{on(){},removeListener(){},async request({method,params}){
 if(method==='eth_chainId')return '0x38';
 if(method==='personal_sign'){signedText=Buffer.from(params[0].slice(2),'hex').toString('utf8');return '0x'+'1'.repeat(130);}
 return [wallet];
}}},location:{origin},TextEncoder,URL,AbortSignal,crypto,clearTimeout(){},setTimeout(){},
fetch:async(url,opt)=>{sent=JSON.parse(opt.body);return handleAdmin(new Request(url,{...opt,headers:{...opt.headers,Origin:origin}}));}};
const ui=fs.readFileSync(new URL('../portal/admin/admin.js', import.meta.url),'utf8').replace('const config = null;',`const config = {endpoint:${JSON.stringify(endpoint)},publishableKey:'test'};`);
vm.runInNewContext(ui,context);
await node('issue').onclick();
const code=node('invite-code').textContent;
assert.match(code,/^[a-f0-9]{64}$/);
assert.equal(node('invite-result').hidden,false);
assert.match(signedText,/Invite: one use, valid for 60 minutes/);
assert.equal(createHash('sha256').update(code).digest('hex'),globalThis.stub.digest);
assert.equal(rpcCalled,1);
node('invite-hide').onclick();
assert.equal(node('invite-code').textContent,'');
assert.equal(node('invite-result').hidden,true);
const invalid=await handleAdmin(new Request(endpoint,{method:'POST',headers:{Origin:origin},body:JSON.stringify({...sent,action:'queue'})}));
assert.equal(invalid.status,401);
assert.equal(rpcCalled,1);
console.log('PASS: frontend/handler message matches; one-time display and hash-only RPC; action substitution refused with mocked wallet');
