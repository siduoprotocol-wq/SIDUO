import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { shopPilotTarget } from "../supabase/functions/wallet-shop/target.mjs";

test("release candidate fails closed for an unset switch or any other backend",()=>{
 const endpoint="https://iboscmmfdiqrmahbeeqg.supabase.co";
 for(const flag of [undefined,"true","false","disabled","enabled "])
  assert.equal(shopPilotTarget(endpoint,flag),null);
 for(const wrong of [undefined,"https://vzqrbdgdbqfhunuthmiz.supabase.co",endpoint+"/",endpoint+".invalid"])
  assert.equal(shopPilotTarget(wrong,"enabled"),null);
 assert.deepEqual(shopPilotTarget(endpoint,"enabled"),{origin:"https://siduoprotocol.com",endpoint});
});

test("checked-in storefront performs no network, wallet, or DOM access",async()=>{
 const source=await readFile(new URL("../portal/shop/shop.js",import.meta.url),"utf8");
 const denied=()=>assert.fail("the disabled storefront touched an external interface");
 for(const origin of ["https://siduoprotocol.com","https://staging.siduoprotocol.com"]){
  const context={location:{origin},fetch:denied};
  for(const name of ["window","document"]) Object.defineProperty(context,name,{get:denied});
  vm.runInNewContext(source,context);
 }
 const html=await readFile(new URL("../portal/shop/index.html",import.meta.url),"utf8");
 for(const id of ["member","admin"]) assert.match(html,new RegExp('<button id="'+id+'" disabled>'));
});
