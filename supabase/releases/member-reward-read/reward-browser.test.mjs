import assert from "node:assert/strict";
import {readFileSync as read} from "node:fs";
import chromiumBinary from "@sparticuz/chromium";
import {chromium} from "playwright-core";
const site="https://siduoprotocol.test",api="https://siduo-api.test",who="0x"+"a".repeat(40), tx="0x"+"b".repeat(64);
const browser=await chromium.launch({executablePath:await chromiumBinary.executablePath(),args:["--no-sandbox","--disable-background-networking"]});
try{
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
 const p=await context.newPage(); let errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({who})=>{
  const events=new Map();window.signs=0;window.walletChange=()=>events.get("accountsChanged")?.([]);
  window.ethereum={on(k,cb){events.set(k,cb);},removeListener(k){events.delete(k);},async request({method}){
   if(method==="eth_accounts"||method==="eth_requestAccounts")return [who];if(method==="eth_chainId")return "0x38";
   if(method==="personal_sign"){window.signs++;return "0x"+"f".repeat(130);} throw Error(method);
  }};
 },{who});
 let mode="records";
 await p.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url()),json=(status,json)=>route.fulfill({status,json,headers:{"access-control-allow-origin":site,"access-control-allow-headers":"*","access-control-allow-methods":"POST, OPTIONS"}});
  if(url.origin===site&&url.pathname==="/portal/member/")return route.fulfill({contentType:"text/html",body:read(new URL("../../../portal/member/index.html",import.meta.url),"utf8")});
  if(url.origin===site&&url.pathname==="/portal/member/member.js")return route.fulfill({contentType:"text/javascript",body:read(new URL("../../../portal/member/member.js",import.meta.url),"utf8").replaceAll("https://siduoprotocol.com",site).replace("https://iboscmmfdiqrmahbeeqg.supabase.co",api)});
  if(url.origin!==api)return route.abort();
  if(req.method()==="OPTIONS")return json(200,{});
  const now=Date.now(),end=new Date(now+300000).toISOString(),prepared_at=new Date(now).toISOString(),body=req.postDataJSON();
  if(url.pathname.endsWith("/wallet-challenge")){
   const nonce="5".repeat(32);
   return json(200,{success:true,wallet:who,chainId:56,nonce,expires_at:end,message:[new URL(site).host+" wants you to sign in with your Ethereum account:",who,"","Sign in to SIDUO to view your registration status. No transfers or token approvals.","","URI: "+site+"/portal/member/","Version: 1","Chain ID: 56","Nonce: "+nonce,"Issued At: "+prepared_at,"Expiration Time: "+end].join("\n")});
  }
  if(body.action==="login_with_referrals")return json(200,{session:"fixture",wallet:who,expires_at:now+300000,registration:{status:"approved",created_at:prepared_at,reviewed_at:prepared_at}});
  assert.equal(body.action,"member_reward_history");assert.equal(body.session,"fixture");
  return json(200,{rewards:mode==="empty"?[]:[
    {amount_raw:"1000000000000000001",status:"prepared",prepared_at,confirmed_at:null,tx_hash:null},
    {amount_raw:"9000000000000000000",status:"confirmed",prepared_at,confirmed_at:prepared_at,tx_hash:tx}
  ]});
 });
 await p.goto(site+"/portal/member/");await p.evaluate(()=>window.memberVerified("offline-fixture"));
 await p.locator("#login").click();await p.getByRole("button",{name:"我的奖励",exact:true}).click();
 await p.getByText("1.000000000000000001 SO",{exact:true}).waitFor();await p.getByText(/待核验，未确认发放/).waitFor();
 assert.equal(await p.getByRole("link",{name:"查看 BscScan 交易"}).getAttribute("href"),"https://bscscan.com/tx/"+tx);
 assert.equal(await p.getByRole("link",{name:"查看 BscScan 交易"}).count(),1);
 mode="empty";await p.locator("#read-rewards").click();await p.getByText("暂无邀请奖励记录。",{exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>window.signs),1);
 mode="records";await p.locator("#read-rewards").click();await p.getByText("1.000000000000000001 SO",{exact:true}).waitFor();
 await p.evaluate(()=>window.walletChange());
 assert.equal(await p.locator("#own-reward-history").textContent(),"");
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);
 assert.deepEqual(errors,[]);
 console.log("PASS: 390px wallet fixture: pending vs confirmed, exact SO, tx link, empty state and session switch clearing");
}finally{await browser.close();}
