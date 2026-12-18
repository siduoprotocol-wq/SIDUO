import chromiumBinary from "@sparticuz/chromium";
import assert from "node:assert/strict";
import {readFileSync as read} from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { chromium } from "playwright-core";
const db=new PGlite();
await db.exec(`
create role anon;create role authenticated;create role service_role;
create table public.admin_wallets(wallet_address text primary key,role text,is_active boolean);
create table public.registrations(wallet_address text,chain_id int,status text);
create table public.admin_audit_log(id uuid default gen_random_uuid() primary key,admin_wallet text,action text,registration_id uuid,details jsonb,created_at timestamptz default clock_timestamp());
create unique index admin_review_nonce_once on public.admin_audit_log(admin_wallet,(details->>'review_nonce')) where details ? 'review_nonce';`);
await db.exec(read(new URL("./announcements.sql",import.meta.url),"utf8"));
const [superuser,ordinary,member,pending]=["1","2","3","4"].map(x=>"0x"+x.repeat(40));
await db.query("insert into admin_wallets values($1,'super_admin',true),($2,'admin',true)",[superuser,ordinary]);
await db.query("insert into registrations values($1,56,'approved'),($2,56,'pending')",[member,pending]);
const site="https://staging.siduoprotocol.test",api="https://siduo-api.test";
const browser=await chromium.launch({executablePath:await chromiumBinary.executablePath(),args:["--no-sandbox","--disable-background-networking"]});
try {
const ui=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
let failures=[];
async function open(kind,actor){
 const p=await ui.newPage();p.on("pageerror",e=>failures.push(e.message));
 await p.addInitScript(a=>{
  window.signs=0;window.ethereum={on(){},removeListener(){},async request({method}){
    if(method==="eth_accounts"||method==="eth_requestAccounts")return[a];
    if(method==="eth_chainId")return "0x38";
    if(method==="personal_sign"){window.signs++;return "0x"+"f".repeat(130);}
    throw Error("unexpected method "+method);
  }};
 },actor);
 await p.route("**/*",async route=>{
 const req=route.request(),path=new URL(req.url()).pathname;
 const json=(status,json)=>route.fulfill({status,json,headers:{"access-control-allow-origin":site,"access-control-allow-headers":"*","access-control-allow-methods":"POST, OPTIONS"}});
 if(req.url().startsWith(site+"/")){
  if(path===`/portal/${kind}/`)return route.fulfill({contentType:"text/html",body:read(new URL(`../../../portal/${kind}/index.html`,import.meta.url),"utf8")});
  if(path===`/portal/${kind}/${kind}.js`)return route.fulfill({contentType:"application/javascript",body:read(new URL(`../../../portal/${kind}/${kind}.js`,import.meta.url),"utf8").replaceAll("https://siduoprotocol.com",site).replace("https://iboscmmfdiqrmahbeeqg.supabase.co",api)});
  return route.abort();
 }
 if(!req.url().startsWith(api+"/"))return route.abort();
 if(req.method()==="OPTIONS")return json(200,{});
 try {
 const d=req.postDataJSON();
 if(path.endsWith("/wallet-admin")){
  assert.equal(d.admin,actor);assert.ok(d.session===actor||d.signature);
  const b=d.announcement;
  const r=await db.query("select public.admin_member_announcements($1,$2,$3,$4,$5,$6,$7) as value",[actor,d.action.slice(13),b?.id??null,b?.revision??null,b?.title??null,b?.content??null,d.operation_nonce??d.nonce]);
  return json(200,{result:r.rows[0].value,session:{token:actor,expiresAt:Date.now()+120000}});
 }
 if(path.endsWith("/wallet-challenge")){
  const now=Date.now(),end=new Date(now+300000).toISOString(),nonce="5".repeat(32);
  const message=[new URL(site).host+" wants you to sign in with your Ethereum account:",actor,"","Sign in to SIDUO to view your registration status. No transfers or token approvals.","","URI: "+site+"/portal/member/","Version: 1","Chain ID: 56","Nonce: "+nonce,"Issued At: "+new Date(now).toISOString(),"Expiration Time: "+end].join("\n");
  return json(200,{success:true,wallet:actor,chainId:56,nonce,message,expires_at:end});
 }
 if(path.endsWith("/wallet-member")&&d.action==="login_with_referrals"){
  assert.equal(d.wallet,actor);
  return json(200,{session:actor,wallet:actor,expires_at:Date.now()+300000,registration:{status:actor===member?"approved":"pending",created_at:new Date().toISOString(),reviewed_at:new Date().toISOString()}});
 }
 if(path.endsWith("/wallet-member")&&d.action==="member_announcements"){
  assert.equal(d.session,actor);
  return json(200,{announcements:(await db.query("select public.member_announcements_feed($1) as value",[actor])).rows[0].value});
 }
 failures.push("unexpected route "+path+":"+d.action);return json(400,{});
 }catch(e){if(e.message==="SUPER_ADMIN_REQUIRED"||e.message==="MEMBER_REQUIRED")return json(403,{});failures.push(e.message);return json(500,{});}
 });
 await p.goto(site+"/portal/"+kind+"/");
 if(kind==="admin"){await p.getByRole("button",{name:"系统公告",exact:true}).click();await p.getByRole("button",{name:"查看公告",exact:true}).click();}
 else{
  await p.evaluate(()=>window.memberVerified("offline-fixture"));
  await p.locator("#login").click();
  await p.getByRole("button",{name:"消息中心",exact:true}).click();
 }
 return p;
}
const wait=(page,text)=>page.getByText(text,{exact:true}).first().waitFor({timeout:8000});
const admin=await open("admin",superuser);
await wait(admin,"暂无公告。");
const restricted=await open("admin",ordinary);await wait(restricted,"仅超级管理员可以管理公告。");
const approved=await open("member",member);await wait(approved,"暂无已发布公告。");
const waiting=await open("member",pending);await wait(waiting,"通过会员审核后可查看官方公告。");assert.ok(await waiting.locator("#read-announcements").isDisabled());
await admin.locator("#announcement-title").fill("测试公告");await admin.locator("#announcement-content").fill("<b>正文</b>\n下一行");
await admin.getByRole("button",{name:"保存草稿",exact:true}).click();await wait(admin,"草稿已保存，会员还看不到。");
const refresh=()=>approved.locator("#read-announcements").click();
await refresh();await wait(approved,"暂无已发布公告。");
admin.once("dialog",d=>d.dismiss());await admin.getByRole("button",{name:"发布给会员",exact:true}).click();
assert.equal((await db.query("select state from member_announcements")).rows[0].state,"draft");
admin.once("dialog",d=>d.accept());await admin.getByRole("button",{name:"发布给会员",exact:true}).click();await wait(admin,"公告已发布到会员消息中心。");
await refresh();await wait(approved,"测试公告");
assert.match(await approved.locator("#member-announcements p").textContent(),/<b>正文<\/b>/);assert.equal(await approved.locator("#member-announcements b").count(),0);
admin.once("dialog",d=>d.accept());await admin.getByRole("button",{name:"撤下公告",exact:true}).click();await wait(admin,"公告已归档，会员不再可见。");
await refresh();await wait(approved,"暂无已发布公告。");
for(const p of [admin,approved]){assert.equal(await p.evaluate(()=>window.signs),1);assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);}
assert.deepEqual(failures,[]);
console.log("PASS: Chromium 390px; super and ordinary admin, approved and pending member; draft hidden, cancel/publish/withdraw, plain text, one sign-in each");
}finally{await browser.close();await db.close();}
