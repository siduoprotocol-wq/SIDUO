import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {chromium} from "playwright-core";
import chromiumBinary from "@sparticuz/chromium";
const host="https://fulfillment.siduoprotocol.test";
const db=new PGlite();
const read=file=>readFileSync(new URL(file,import.meta.url),"utf8");
const q=async(s,p=[]) => (await db.query(s,p)).rows[0]?.v;
const uuid=()=>crypto.randomUUID();
let browser;
try{
 await db.exec(read("../checkout-inventory-lab/checkout-lab.sql"));
 await db.exec(read("../checkout-fulfillment-lab/fulfillment-lab.sql"));
 const actors={buyer:uuid(),seller:uuid(),mediator:uuid(),outsider:uuid()};
 const item=await q("insert into siduo_checkout_lab.items(stock,price_units) values(2,500) returning id v");
 await db.query("insert into siduo_checkout_lab.sellers values($1,$2)",[item,actors.seller]);
 await db.query("insert into siduo_checkout_lab.mediators values($1,true)",[actors.mediator]);
 async function order(){
   const x=await q("select siduo_checkout_lab.reserve($1,$2,$3,1,$4) v",[actors.buyer,uuid(),item,"2026-12-18T01:00:00Z"]);
   await q("select siduo_checkout_lab.record_simulated_receipt($1,$2,500,'SIM',$3) v",[x.id,uuid(),"2026-12-18T01:01:00Z"]);
   await q("select siduo_checkout_lab.prepare_fulfillment($1) v",[x.id]);return x.id;
 }
 const ops=[],errors=[];
 browser=await chromium.launch({executablePath:await chromiumBinary.executablePath(),args:["--no-sandbox","--disable-background-networking"]});
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
 const desktop=await browser.newContext({viewport:{width:1200,height:860},serviceWorkers:"block"});
 const assets={"/":{file:"index.html",mime:"text/html"},"/demo.css":{file:"demo.css",mime:"text/css"},"/demo.js":{file:"demo.js",mime:"text/javascript"}};
 async function page(role,id,ctx=context){
  const p=await ctx.newPage();p.on("pageerror",e=>errors.push(e.message));
  await p.route("**/*",async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin!==host)return route.abort();
   const asset=assets[url.pathname];
   if(asset&&req.method()==="GET")return route.fulfill({contentType:asset.mime,body:read(asset.file)});
   if(url.pathname!=="/fixture")return route.abort();
   let action="view",arg=null;
   if(req.method()==="POST"){
    const data=req.postDataJSON();
    assert.deepEqual(Object.keys(data).sort(),["action","arg"]);
    ({action,arg}=data);
   }else assert.equal(req.method(),"GET");
   try{
    const order=await q("select siduo_checkout_lab.fulfillment_operation($1,$2,$3,$4) v",[actors[role],id,action,arg]);
    ops.push(role+":"+action);
    return route.fulfill({status:200,json:{role,order}});
   }catch(e){
    if(e.message!=="FULFILLMENT_FORBIDDEN")errors.push(e.message);
    return route.fulfill({status:e.message==="FULFILLMENT_FORBIDDEN"?403:409,json:{error:"fixture refusal"}});
   }
  });
  // URL parameters never pick the database identity; the intercepted request gets a fixed actor.
  await p.goto(host+"/?view="+role);return p;
 }
 const wait=(p,t)=>p.getByText(t,{exact:true}).first().waitFor({timeout:8000});
 const refresh=p=>p.getByRole("button",{name:"刷新状态",exact:true}).click();
 const first=await order();
 const shop=await page("seller",first),buyer=await page("buyer",first),moderator=await page("mediator",first,desktop),stranger=await page("outsider",first);
 await wait(shop,"商家 · 发货");await wait(buyer,"买家 · 收货与售后");await wait(moderator,"管理员 · 售后处理");
 await wait(stranger,"当前身份无权查看或操作此订单。");
 assert.equal(await buyer.getByRole("button",{name:"登记模拟发货"}).count(),0);
 assert.equal(await moderator.getByRole("button",{name:"同意售后"}).count(),0);
 await shop.getByLabel("模拟物流编号",{exact:true}).fill("SIM-A123");
 await shop.getByRole("button",{name:"登记模拟发货"}).click();await wait(shop,"模拟发货已登记。");
 await refresh(buyer);await wait(buyer,"SIM-A123");
 await buyer.getByRole("combobox",{name:"售后原因"}).selectOption("damaged");
 await buyer.getByRole("button",{name:"申请售后"}).click();await wait(buyer,"售后申请已提交。");
 assert.equal(await buyer.getByRole("button",{name:"确认收货"}).count(),0);
 await refresh(moderator);await wait(moderator,"售后处理中");
 await moderator.getByRole("button",{name:"同意售后",exact:true}).click();await wait(moderator,"已记录同意售后，没有退款。");
 await refresh(buyer);await wait(buyer,"已同意售后，未退款");
 assert.equal(await buyer.getByRole("button",{name:"确认收货"}).count(),0);
 assert.equal(await shop.getByRole("button",{name:"同意售后",exact:true}).count(),0);

 const second=await order();
 const s=await page("seller",second),b=await page("buyer",second),m=await page("mediator",second);
 await s.getByLabel("模拟物流编号",{exact:true}).fill("SIM-B123");
 await s.getByRole("button",{name:"登记模拟发货"}).click();await wait(s,"模拟发货已登记。");
 await refresh(b);await wait(b,"SIM-B123");
 await b.getByRole("button",{name:"申请售后"}).click();await wait(b,"售后申请已提交。");
 await refresh(m);await wait(m,"售后处理中");
 await m.getByRole("button",{name:"拒绝售后",exact:true}).click();await wait(m,"已记录拒绝售后。");
 await refresh(b);await wait(b,"售后已拒绝");
 await b.getByRole("button",{name:"确认收货",exact:true}).click();await wait(b,"已收货");
 for(const p of [shop,buyer,moderator,stranger,s,b,m])assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 assert.deepEqual(errors,[]);
 assert.deepEqual(ops.filter(x=>!x.endsWith(":view")),["seller:ship","buyer:open_case","mediator:accept_case","seller:ship","buyer:open_case","mediator:reject_case","buyer:receive"]);
 console.log("PASS: mobile + desktop seller/buyer/mediator pages over isolated PostgreSQL; both after-sales outcomes, forbidden observer, no external traffic");
}finally{await browser?.close();await db.close();}
