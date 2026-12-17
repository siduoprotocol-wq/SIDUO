import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {readFile} from "node:fs/promises";
import vm from "node:vm";
import {start} from "../prototypes/member-shop/server.mjs";
test("local demo runs the full member-to-admin order flow without overselling",async()=>{
 const app=await start();
 const api=async(p,path,body)=>{const r=await fetch(app.origin+"/api/"+path,{method:body?"POST":"GET",headers:{"x-demo-profile":p,...(body?{"Origin":app.origin,"Content-Type":"application/json"}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()};};
 try{
  assert.match(await(await fetch(app.origin)).text(),/本地流程演示/);
  assert.equal((await api("memberA","catalog")).data.length,2);
  assert.equal((await api("memberA","inventory")).status,403);
  const a={sku:"demo-bag",quantity:1,request:randomUUID()},b={sku:"demo-bag",quantity:1,request:randomUUID()};
  const race=await Promise.all([api("memberA","place",a),api("memberB","place",b)]);
  assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);
  const winner=race[0].status===200?"memberA":"memberB",loser=winner==="memberA"?"memberB":"memberA";
  const request=winner==="memberA"?a:b,order=race.find(x=>x.status===200).data;
  assert.equal((await api(winner,"place",request)).data.id,order.id);
  assert.deepEqual((await api(loser,"orders")).data,[]);
  assert.equal((await api("admin","orders")).data.length,1);
  assert.equal((await api(winner,"advance",{id:order.id,next:"cancelled"})).status,403);
  assert.equal((await api("admin","inventory")).data.find(x=>x.sku==="demo-bag").available,0);
  for(let n=0;n<2;n++)assert.equal((await api("admin","advance",{id:order.id,next:"cancelled"})).data.status,"cancelled");
  assert.equal((await api("admin","inventory")).data.find(x=>x.sku==="demo-bag").available,1);
  const next=(await api(loser,"place",{sku:"demo-bag",quantity:1,request:randomUUID()})).data;
  assert.equal((await api("admin","advance",{id:next.id,next:"preparing"})).data.status,"preparing");
  assert.equal((await api("admin","advance",{id:next.id,next:"fulfilled"})).data.status,"fulfilled");
 }finally{await app.close();}
});


test("preview page drives orders and admin actions through its actual local API",async()=>{
 const app=await start();
 try{
  const nodes=new Map();
  const fake=()=>({children:[],textContent:"",append(...x){this.children.push(...x);},replaceChildren(){this.children=[];}});
  const id=name=>{if(!nodes.has(name))nodes.set(name,fake());return nodes.get(name);};
  id("profile").value="memberA";
  const calls=[];
  const tree={getElementById:id,createElement:fake,querySelectorAll:()=>[]};
  const src=await readFile(new URL("../prototypes/member-shop/screen.js",import.meta.url),"utf8");
  vm.runInNewContext(src,{document:tree,crypto,fetch:(path,opt)=>{
    calls.push([path,opt.headers["x-demo-profile"]]);
    return fetch(app.origin+path,{...opt,headers:{...opt.headers,...(opt.method==="POST"?{Origin:app.origin}:{})}});
  }});
  const waitFor=async(fn)=>{for(let n=0;n<50;n++){if(fn())return;await new Promise(r=>setTimeout(r,12));}throw Error("Preview did not update");};
  await waitFor(()=>id("catalog").children.length===2);
  const buy=id("catalog").children[0].children[2].children[0];
  assert.match(buy.textContent,/测试订单/);
  await buy.onclick();
  assert.equal(id("orders").children[0].children[0].textContent,"已提交");
  assert.match(id("status").textContent,/未收款/);
  id("profile").value="memberB";
  id("profile").onchange();
  await waitFor(()=>id("orders").children[0]?.textContent==="暂无测试订单。");
  id("profile").value="admin";
  id("profile").onchange();
  await waitFor(()=>id("orders").children[0]?.children[0]?.textContent==="已提交");
  await id("orders").children[0].children[3].children[1].onclick();
  assert.equal(id("orders").children[0].children[0].textContent,"已取消");
  assert.ok(calls.some(([p,role])=>p==="/api/advance"&&role==="admin"));
 }finally{await app.close();}
});
