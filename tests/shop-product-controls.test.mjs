import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {randomUUID} from "node:crypto";
const src=readFileSync(new URL("../portal/shop/shop.js",import.meta.url),"utf8").replace("const config = null;",'const config = {endpoint:"https://vzqrbdgdbqfhunuthmiz.supabase.co",publishableKey:"sb_publishable_abcdefghijklmnopqrstuvwxyz"};');
const address="0x"+"a".repeat(40);
class El{
 constructor(tag){this.tag=tag;this.children=[];this.textContent="";this.disabled=false;}
 append(...elements){this.children.push(...elements);}
 replaceChildren(...elements){this.children=[...elements];}
}
function ui(){
 const nodes=new Map(), requests=[], listeners={}; let signatures=0,connectPrompts=0;
 const get=id=>{if(!nodes.has(id))nodes.set(id,new El("div"));return nodes.get(id);};
 const provider={on:(e,f)=>listeners[e]=f,removeListener:e=>delete listeners[e],request:async({method})=>{if(method==="personal_sign")signatures++;if(method==="eth_requestAccounts")connectPrompts++;return ({eth_requestAccounts:[address],eth_accounts:[address],eth_chainId:"0x38",personal_sign:"mock-signature"})[method];}};
 const products=[{sku:"alpha-bag",title:"测试帆布袋",available:1,is_active:true},{sku:"empty-bag",title:"空库存",available:0,is_active:false}];
 function flatten(el){return [el,...el.children.flatMap(flatten)];}
 function reply({operation,args}){
  if(operation==="product"){
   const [sku,title,is_active]=args;
   const item=products.find(p=>p.sku===sku);
   if(item)Object.assign(item,{title,is_active});else products.push({sku,title,is_active,available:0});
   return {sku,is_active};
  }
  return {items:operation==="admin_dashboard"?products:products.filter(p=>p.is_active).map(p=>({...p,in_stock:p.available>0})),orders:[]};
 }
 vm.runInNewContext(src,{document:{getElementById:get,createElement:x=>new El(x),querySelectorAll:()=>[...flatten(get("items")),...flatten(get("orders"))].filter(x=>x.tag==="button")},
 window:{confirm:()=>true,SIDUOWalletPicker:{create:()=>({current:()=>provider})}},location:{origin:"https://staging.siduoprotocol.com"},fetch:async(url,req)=>{
  const d=JSON.parse(req.body);requests.push(d);
  const isSignIn=d.operation==="admin_sign_in";
  if(isSignIn)assert.ok(d.signature);
  if(["admin_dashboard","product","adjust","advance"].includes(d.operation)){assert.equal(d.signature,undefined);assert.ok(req.headers["x-siduo-shop-session"]);}
  const data=reply(isSignIn?{...d,operation:"admin_dashboard"}:d);
  return {ok:true,json:async()=>isSignIn?{data,session:{token:"k".repeat(150),expiresAt:Date.now()+600000}}:{data}};
 },crypto:{randomUUID},URL,AbortSignal,TextEncoder,setTimeout:()=>1,clearTimeout:()=>{}});
 const entries=()=>flatten(get("items"));const productButton=label=>entries().find(el=>el.tag==="button"&&el.textContent===label);
 return {get,entries,productButton,products,requests,listeners,count:()=>[signatures,connectPrompts]};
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
