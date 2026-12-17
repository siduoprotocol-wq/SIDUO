import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
const src=readFileSync(new URL("../portal/shop/shop.js",import.meta.url),"utf8").replace("const config = null;",'const config = {endpoint:"https://vzqrbdgdbqfhunuthmiz.supabase.co",publishableKey:"sb_publishable_abcdefghijklmnopqrstuvwxyz"};');
const address="0x"+"a".repeat(40);
class El{
 constructor(tag){this.tag=tag;this.children=[];this.textContent="";this.disabled=false;this.parentNode=null;}
 get isConnected(){return !!this.parentNode;}
 append(...elements){for(const x of elements)this.insertBefore(x,null);}
 insertBefore(element,position){
  if(element===position)return;
  element.remove();
  const i=position?this.children.indexOf(position):this.children.length;
  if(i<0)throw Error("Unknown DOM reference");
  this.children.splice(i,0,element);element.parentNode=this;
 }
 remove(){if(this.parentNode){this.parentNode.children.splice(this.parentNode.children.indexOf(this),1);this.parentNode=null;}}
 replaceWith(next){if(this.parentNode){this.parentNode.insertBefore(next,this);this.remove();}}
 replaceChildren(...elements){for(const x of [...this.children])x.remove();this.append(...elements);}
 setAttribute(k,v){(this.attrs??={})[k]=v;}
 getAttribute(k){return this.attrs?.[k]??null;}
 removeAttribute(k){if(this.attrs)delete this.attrs[k];}
 querySelector(s){return s==="form.product-form"?this.children.find(x=>x.tag==="form"&&x.className?.split(" ").includes("product-form")):null;}
}
function ui(){
 const nodes=new Map(), requests=[], listeners={}; let signatures=0,connectPrompts=0; const held=[];
 const get=id=>{if(!nodes.has(id))nodes.set(id,new El("div"));return nodes.get(id);};
 const provider={on:(e,f)=>listeners[e]=f,removeListener:e=>delete listeners[e],request:async({method})=>{if(method==="personal_sign")signatures++;if(method==="eth_requestAccounts")connectPrompts++;return ({eth_requestAccounts:[address],eth_accounts:[address],eth_chainId:"0x38",personal_sign:"mock-signature"})[method];}};
 const products=[{sku:"alpha-bag",title:"测试帆布袋",available:1,is_active:true},{sku:"empty-bag",title:"空库存",available:0,is_active:false}];
 const orders=[{id:"order-a",sku:"alpha-bag",quantity:1,status:"placed"},{id:"order-b",sku:"empty-bag",quantity:1,status:"placed"}];
 function flatten(el){return [el,...el.children.flatMap(flatten)];}
 function reply({operation,args}){
  if(operation==="place")return {id:"some-test-order",status:"placed"};
  if(operation==="advance"){const order=orders.find(o=>o.id===args[0]);order.status=args[1];return {...order};}
  if(operation==="adjust"){
   const [sku,delta]=args;const item=products.find(p=>p.sku===sku);item.available+=delta;return {sku,available:item.available};
  }
  if(operation==="product"){
   const [sku,title,is_active]=args;
   const item=products.find(p=>p.sku===sku);
   if(item)Object.assign(item,{title,is_active});else products.push({sku,title,is_active,available:0});
   return {sku,is_active};
  }
  return {items:operation==="admin_dashboard"?products:products.filter(p=>p.is_active).map(p=>({...p,in_stock:p.available>0})),orders:operation==="admin_dashboard"?orders:[]};
 }
 vm.runInNewContext(src,{document:{getElementById:get,createElement:x=>new El(x),createDocumentFragment:()=>new El("fragment"),querySelectorAll:()=>[...flatten(get("draft-box")),...flatten(get("items")),...flatten(get("orders"))].filter(x=>x.tag==="button")},
 window:{confirm:()=>true,SIDUOWalletPicker:{create:()=>({current:()=>provider})}},location:{origin:"https://staging.siduoprotocol.com"},fetch:async(url,req)=>{
  const d=JSON.parse(req.body);requests.push({...d,sessionHeader:req.headers["x-siduo-shop-session"]});
  let sampled;
  const i=held.findIndex(x=>x.action===d.operation&&(x.key===undefined||x.key===d.args[0]));
  if(i>=0){
   const [wait]=held.splice(i,1);
   if(wait.snapshot)sampled=JSON.parse(JSON.stringify(reply(d)));
   const fail=await wait.promise;
   if(fail)return {ok:false,status:503,json:async()=>({error:"SHOP_UNAVAILABLE"})};
  }
  const isSignIn=d.operation==="admin_sign_in"||d.operation==="member_sign_in";
  if(isSignIn)assert.ok(d.signature);
  if(["admin_dashboard","member_dashboard","product","adjust","advance","place"].includes(d.operation)){assert.equal(d.signature,undefined);assert.ok(req.headers["x-siduo-shop-session"]);}
  const data=sampled??reply(isSignIn?{...d,operation:d.operation==="admin_sign_in"?"admin_dashboard":"member_dashboard"}:d);
  return {ok:true,json:async()=>isSignIn?{data,session:{token:"k".repeat(168),expiresAt:Date.now()+1790000}}:
    req.headers["x-siduo-shop-session"]?{data,session:{token:"r".repeat(168),expiresAt:Date.now()+1800000}}:{data}};
 },crypto:{randomUUID},URL,AbortSignal,TextEncoder,setTimeout:()=>1,clearTimeout:()=>{}});
 const entries=()=>[...flatten(get("draft-box")),...flatten(get("items"))];const productButton=label=>entries().find(el=>el.tag==="button"&&el.textContent===label);
 return {get,entries,productButton,products,requests,listeners,count:()=>[signatures,connectPrompts],
 hold(action,{key,snapshot=false}={}){let resolve;const promise=new Promise(r=>resolve=r);held.push({action,promise,key,snapshot});return resolve;}};
}
test("approved admin can save a uniquely named hidden zero-stock draft",async()=>{
 const u=ui(); await u.get("admin").onclick();
 const form=u.entries().find(x=>x.tag==="form");const input=u.entries().find(x=>x.tag==="input");
 input.value=" 测试商品 A ";await form.onsubmit({preventDefault(){}});
 const op=u.requests.findLast(x=>x.operation==="product");assert.equal(op.operation,"product");assert.match(op.args[0],/^trial-[a-f0-9]{32}$/);
 assert.deepEqual(op.args.slice(1),["测试商品 · 测试商品 A",false]);
 assert.equal(u.products.at(-1).available,0);assert.deepEqual(u.count(),[1,1]);
 await u.get("admin").onclick();assert.deepEqual(u.count(),[1,1]);
});
test("admin can hide and restore the same stocked item without touching stock",async()=>{
 const u=ui();await u.get("admin").onclick();
 assert.equal(u.productButton("上架测试商品").disabled,true);
 await u.productButton("下架测试商品").onclick();
 assert.deepEqual(u.requests.findLast(x=>x.operation==="product").args,["alpha-bag","测试帆布袋",false]); assert.equal(u.products[0].available,1);
 await u.get("member").onclick();
 assert.ok(!u.entries().some(x=>x.tag==="form"||x.textContent==="测试帆布袋"));
 await u.get("admin").onclick();
 await u.productButton("上架测试商品").onclick();
 assert.deepEqual(u.requests.findLast(x=>x.operation==="product").args,["alpha-bag","测试帆布袋",true]); assert.equal(u.products[0].available,1);
});
test("member view and a changed wallet cannot retain admin controls",async()=>{
 const u=ui();await u.get("member").onclick();assert.ok(!u.entries().some(x=>x.tag==="form"));
 await u.get("admin").onclick();assert.ok(u.entries().some(x=>x.tag==="form"));
 u.listeners.accountsChanged();assert.ok(!u.entries().some(x=>x.tag==="form"));
});

test("clicking logout clears the dashboard and the next login requires one new signature",async()=>{
 const u=ui();await u.get("admin").onclick();
 await u.get("admin").onclick();assert.deepEqual(u.count(),[1,1]);
 u.get("logout").onclick();assert.ok(!u.entries().some(x=>x.tag==="form"));
 await u.get("admin").onclick();assert.deepEqual(u.count(),[2,2]);
});

test("an unchanged dashboard refresh keeps the existing controls and draft field",async()=>{
 const u=ui();await u.get("admin").onclick();
 const before=u.entries().find(x=>x.tag==="form"),input=u.entries().find(x=>x.tag==="input");
 const card=u.entries().find(x=>x.tag==="article");
 input.value="保留草稿";
 await u.get("admin").onclick();
 assert.equal(u.entries().find(x=>x.tag==="article"),card);
 assert.equal(u.entries().find(x=>x.tag==="form"),before);
 assert.equal(u.entries().find(x=>x.tag==="input").value,"保留草稿");
});
test("slow stock adjustment retains cards, preserves draft input, and paints after success",async()=>{
 const u=ui();await u.get("admin").onclick();
 const [card,unrelated]=u.entries().filter(x=>x.tag==="article"),input=u.entries().find(x=>x.tag==="input");
 input.value="保留草稿";
 const up=u.productButton("补货 +1"), unrelatedUp=unrelated.children.find(x=>x.textContent==="补货 +1");
 const settle=u.hold("adjust"), action=up.onclick();
 for(let i=0;i<8;i++)await Promise.resolve();
 assert.equal(up.attrs["aria-busy"],"true");assert.equal(unrelatedUp.disabled,false);
 assert.equal(u.entries().find(x=>x.tag==="article"),card);
 settle(false);await action;
 assert.equal(u.products[0].available,2);assert.ok(u.entries().some(x=>x.textContent==="可用库存：2"));
 assert.equal(u.entries().find(x=>x.tag==="input"),input);assert.equal(input.value,"保留草稿");
 assert.equal(up.attrs["aria-busy"],undefined);assert.deepEqual(u.count(),[1,1]);
 const [changed,unchanged]=u.entries().filter(x=>x.tag==="article");
 assert.notEqual(changed,card);assert.equal(unchanged,unrelated);
});
test("failed stock adjustment leaves cards intact and restores button states",async()=>{
 const u=ui();await u.get("admin").onclick();
 const before=u.entries().find(x=>x.tag==="article"),up=u.productButton("补货 +1");
 const settle=u.hold("adjust"),action=up.onclick();
 for(let i=0;i<8;i++)await Promise.resolve();
 assert.equal(up.disabled,true);settle(true);await action;
 assert.equal(u.entries().find(x=>x.tag==="article"),before);
 assert.equal(up.disabled,false);assert.equal(u.productButton("上架测试商品").disabled,true);
});

test("member signs in once, refreshes and places a test order without another signature",async()=>{
 const u=ui();await u.get("member").onclick();
 const card=u.entries().find(x=>x.tag==="article");
 await u.get("member").onclick();assert.equal(u.entries().find(x=>x.tag==="article"),card);
 assert.deepEqual(u.count(),[1,1]);
 await u.productButton("提交 1 件测试订单").onclick();
 const order=u.requests.findLast(x=>x.operation==="place");
 assert.deepEqual(order.args.slice(0,2),["alpha-bag",1]);assert.match(order.args[2],/^[0-9a-f-]{36}$/);
 assert.deepEqual(u.count(),[1,1]);assert.equal(order.sessionHeader,"r".repeat(168));assert.match(u.get("status").textContent,/不付款、?不发货/);
 assert.ok(!u.entries().some(x=>x.tag==="form"));
 await u.get("admin").onclick();assert.deepEqual(u.count(),[2,2]);
});

const until=async(condition)=>{for(let n=0;n<100;n++){if(condition())return;await Promise.resolve();}assert.fail("request did not start");};
const upAt=(u,i)=>u.get("items").children[i].children.find(x=>x.textContent==="补货 +1");
test("different stock rows submit concurrently but the same SKU is locked",async()=>{
 const u=ui();await u.get("admin").onclick();
 const first=u.hold("adjust",{key:"alpha-bag"}), a=upAt(u,0).onclick();
 await until(()=>u.requests.some(x=>x.operation==="adjust"&&x.args[0]==="alpha-bag"));
 const same=u.get("items").children[0].children.find(x=>x.textContent==="下架测试商品");
 assert.equal(same.disabled,true);await same.onclick();assert.ok(!u.requests.some(x=>x.operation==="product"));
 await upAt(u,1).onclick();
 assert.equal(u.products[0].available,1);assert.equal(u.products[1].available,1);
 assert.equal(upAt(u,0).disabled,true);assert.equal(upAt(u,1).disabled,false);
 first(false);await a;
 assert.equal(u.products[0].available,2);assert.equal(upAt(u,0).disabled,false);
 assert.deepEqual(u.count(),[1,1]);
});
test("a slow stale read cannot overwrite a newer successful write",async()=>{
 const u=ui();await u.get("admin").onclick();
 const stale=u.hold("admin_dashboard",{snapshot:true}), first=upAt(u,0).onclick();
 await until(()=>u.requests.filter(x=>x.operation==="admin_dashboard").length===1);
 await upAt(u,1).onclick();
 const newest=u.get("items").children[1];
 assert.ok(newest.children.some(x=>x.textContent==="可用库存：1"));
 stale(false);await first;
 assert.equal(u.get("items").children[1],newest);
 assert.ok(newest.children.some(x=>x.textContent==="可用库存：1"));
});
test("one order in progress does not block another order",async()=>{
 const u=ui();await u.get("admin").onclick();
 const first=u.hold("advance",{key:"order-a"}), a=u.get("orders").children[0].children.find(x=>x.textContent==="开始处理").onclick();
 await until(()=>u.requests.some(x=>x.operation==="advance"));
 assert.ok(u.get("orders").children[0].children.find(x=>x.textContent==="取消并返还库存").disabled);
 await u.get("orders").children[1].children.find(x=>x.textContent==="开始处理").onclick();
 assert.equal(u.get("orders").children[0].children[0].textContent,"已提交");
 assert.equal(u.get("orders").children[1].children[0].textContent,"处理中");
 first(false);await a;assert.equal(u.get("orders").children[0].children[0].textContent,"处理中");
});
