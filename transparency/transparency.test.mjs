import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const source=fs.readFileSync("verify.js","utf8");
const host="https://bsc-dataseed.bnbchain.org";
const backup="https://bsc-dataseed-public.bnbchain.org";
const word=x=>x.toString(16).padStart(64,"0");
const rawSymbol="0x"+word(32)+word(2)+"534f".padEnd(64,"0");
function ui(mode){
 const nodes=new Map(),calls=[];
 const get=id=>{
  if(!nodes.has(id))nodes.set(id,{hidden:false,disabled:true,removeAttribute(key){delete this[key];},addEventListener(event,cb){this.cb=cb;}});
  return nodes.get(id);
 };
 const fetch=async(endpoint,options)=>{
  const {id,method,params}=JSON.parse(options.body);
  calls.push({endpoint,method,params});
  assert.equal(options.credentials,"omit");
  if(mode==="fail"||mode==="fallback"&&endpoint===host)throw Error("offline");
  let result;
  if(method==="eth_chainId")result="0x38";
  else if(method==="eth_getBlockByNumber")result={number:"0x123",timestamp:"0x69000000",hash:"0x"+"a".repeat(64)};
  else{
   assert.equal(method,"eth_call"); assert.equal(params[1],"0x123");
   assert.equal(params[0].to,"0x0cd87a7812ea5E9B87A4B9fb7aA516D509673E3f");
   result=({"0x18160ddd":"0x"+word(mode==="mismatch"?1n:80000000n*10n**18n),"0x313ce567":"0x"+word(18),"0x95d89b41":rawSymbol})[params[0].data];
  }
  return {ok:true,json:async()=>({id,jsonrpc:"2.0",result})};
 };
 vm.runInNewContext(source,{document:{getElementById:get},fetch,AbortSignal});
 return {get,calls};
}
test("no RPC before click; matched reads are at the same block",async()=>{
 const a=ui("ok");assert.equal(a.calls.length,0);await a.get("check").cb();
 assert.equal(a.calls.length,5);assert.match(a.get("result").textContent,/本次调用核对一致/);
 assert.equal(a.get("observed-block").href,"https://bscscan.com/block/291");
});
test("fallback succeeds, and disagreement is reported as a warning",async()=>{
 let a=ui("fallback"); await a.get("check").cb(); assert.ok(a.calls.some(x=>x.endpoint===backup)); assert.match(a.get("result").textContent,/本次调用核对一致/);
 a=ui("mismatch"); await a.get("check").cb(); assert.match(a.get("result").textContent,/不一致/);
});
test("unavailable RPC never produces verified text or block link",async()=>{
 const a=ui("fail");await a.get("check").cb();assert.match(a.get("result").textContent,/当前无法/);assert.equal(a.get("observed-block").hidden,true);assert.equal(a.get("check").disabled,false);
});
