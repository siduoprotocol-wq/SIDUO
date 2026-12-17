import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import {randomUUID,createHmac} from "node:crypto";
import {createAdminSessions} from "../supabase/functions/wallet-shop/admin-session.mjs";
import {createShopHandler,shopMessage} from "../supabase/functions/wallet-shop/handler.mjs";

test("wallet-scoped shop requests bind action and arguments, prevent replay, and enforce roles",async()=>{
 const {PGlite}=await import(process.env.SIDUO_PGLITE_ENTRY?pathToFileURL(process.env.SIDUO_PGLITE_ENTRY).href:"@electric-sql/pglite");
 const db=new PGlite(),origin="https://staging.siduoprotocol.com", endpoint="https://vzqrbdgdbqfhunuthmiz.supabase.co";
 const wallets={a:"0x"+"a".repeat(40),b:"0x"+"b".repeat(40),pending:"0x"+"c".repeat(40),admin:"0x"+"d".repeat(40)};
 const fake=(message,name)=>"0x"+createHmac("sha512","test only "+name).update(message).digest("hex")+"00";
 async function fixture(){
  await db.exec(`create role anon; create role authenticated; create role service_role;
   create table public.registrations(id uuid primary key default gen_random_uuid(),wallet_address text unique,chain_id int,status text);
   create table public.admin_wallets(wallet_address text primary key,role text,is_active boolean);`);
  await db.query("insert into public.registrations(wallet_address,chain_id,status) values ($1,56,'approved'),($2,56,'approved'),($3,56,'pending')",[wallets.a,wallets.b,wallets.pending]);
  await db.query("insert into public.admin_wallets values ($1,'admin',true)",[wallets.admin]);
  for(const file of ["member-shop-core.sql","member-shop-inventory-read.sql","member-shop-auth.sql"]){
   await db.exec(await readFile(new URL("../supabase/proposals/"+file,import.meta.url),"utf8"));
  }
 }
 const secret="local test data only; xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx";
 let testTime=Date.now();
 const adminSessions=await createAdminSessions(secret,origin,endpoint,()=>testTime);
 const handler=createShopHandler({origin,endpoint,adminSessions,
  recover:async({message,signature})=>Object.keys(wallets).map(k=>fake(message,k)===signature?wallets[k]:null).find(Boolean),
  dispatch:async x=>{try{
   return await db.transaction(async tx=>{
    await tx.exec("set local role service_role");
    const y=await tx.query("select public.member_shop_request($1,$2,$3::jsonb,$4,$5) as result",[x.p_actor,x.p_op,JSON.stringify(x.p_args),x.p_nonce,x.p_issued_at]);
    return {data:y.rows[0].result};
   });
  }catch(e){return {error:{message:e.message}};}}
 });
 function make(name,operation,args,extra={}){
  const wallet=wallets[name],nonce=extra.nonce??randomUUID().replaceAll("-",""),issued=extra.issued??new Date().toISOString();
  return {wallet,operation,args,nonce,issued,signature:fake(shopMessage(origin,endpoint,wallet,operation,args,nonce,issued),name)};
 }
 async function send(b,site=origin,token){
  const r=await handler(new Request(endpoint,{method:"POST",headers:{Origin:site,"Content-Type":"application/json",...(token?{"x-siduo-shop-session":token}:{})},body:JSON.stringify(b)}));
  return {status:r.status,body:await r.json().catch(()=>({}))};
 }
 try {
  await fixture();
  assert.equal((await send(make("a","catalog",[]),"https://siduoprotocol.com")).status,403);
  assert.equal((await send(make("pending","member_dashboard",[]))).status,403);
  assert.equal((await send(make("a","admin_dashboard",[]))).status,403);
  assert.equal((await send(make("a","catalog",[],{issued:new Date(Date.now()-180000).toISOString()}))).status,401);
  assert.equal((await send(make("admin","product",["sku-test","测试商品",true]))).status,200);
  assert.equal((await send(make("admin","adjust",["sku-test",1,randomUUID()]))).status,200);
  const orderKey=randomUUID(),payload=make("a","place",["sku-test",1,orderKey]);
  assert.equal((await send({...payload,args:["sku-test",2,orderKey]})).status,401);
  assert.equal((await send({...payload,wallet:wallets.b})).status,401);
  const created=await send(payload);
  assert.equal(created.status,200);
  assert.equal((await send(payload)).body.error,"SHOP_SIGNATURE_REPLAY");
  assert.equal((await send(make("a","place",["sku-test",1,orderKey]))).body.data.id,created.body.data.id);
  assert.deepEqual((await send(make("b","member_dashboard",[]))).body.data.orders,[]);
  const dashboard=(await send(make("admin","admin_dashboard",[]))).body.data;
  assert.equal(dashboard.orders[0].id,created.body.data.id);
  assert.equal(dashboard.items[0].available,0);
  assert.equal((await send(make("a","advance",[created.body.data.id,"cancelled"]))).status,403);
  assert.equal((await send(make("admin","advance",[created.body.data.id,"cancelled"]))).body.data.status,"cancelled");
  assert.equal((await send(make("admin","inventory",[]))).body.data[0].available,1);
  const denied=await send(make("a","admin_sign_in",[]));
  assert.equal(denied.status,403);assert.equal(denied.body.session,undefined);
  const signedLogin=make("admin","admin_sign_in",[]);
  const authed=await send(signedLogin);assert.equal(authed.status,200);
  const token=authed.body.session.token;
  assert.equal((await send(signedLogin)).status,409);
  assert.equal((await send({operation:"admin_dashboard",args:[]},origin,token)).status,200);
  assert.equal((await send({operation:"product",args:["sku-draft","测试后台草稿",false]},origin,token)).status,200);
  assert.equal((await send({operation:"adjust",args:["sku-draft",1,randomUUID()]},origin,token)).status,200);
  assert.equal((await send({operation:"member_dashboard",args:[]},origin,token)).status,400);
  assert.equal((await send({operation:"admin_dashboard",args:[],wallet:wallets.a},origin,token)).status,400);
  const forged=token.slice(0,-1)+(token.at(-1)==="0"?"1":"0");
  assert.equal((await send({operation:"admin_dashboard",args:[]},origin,forged)).status,401);
  const changedAudience=await createAdminSessions(secret,"https://siduoprotocol.com",endpoint,()=>testTime);
  assert.equal(await changedAudience.verify(token),null);
  testTime+=600001;
  assert.equal((await send({operation:"admin_dashboard",args:[]},origin,token)).status,401);
  testTime-=600001;
  await db.query("update public.admin_wallets set is_active=false where wallet_address=$1",[wallets.admin]);
  assert.equal((await send({operation:"admin_dashboard",args:[]},origin,token)).status,403);
 }finally{await db.close();}
});

