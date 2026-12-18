import assert from "node:assert/strict";
import {mountShopIncomingPanel,fixtureAddresses,fixtureHashes} from "./shop-incoming-panel.mjs";
class Node{
 constructor(tag){this.tag=tag;this.children=[];this.ownerDocument=doc;}
 append(el){this.children.push(el);}
 replaceChildren(){this.children=[];}
 setAttribute(){}
}
const doc={createElement:tag=>new Node(tag)};
const member=new Node("section"),admin=new Node("section");
const id="b1e82604-f42d-44ab-881d-48593f2b57e9";
let memberToken="member",adminToken="admin",signatureCount=0,called=[];
const fetcher=async(url,init)=>{
 const body=JSON.parse(init.body),token=init.headers["x-siduo-shop-session"];
 called.push({body,token});
 assert.equal(token,url.endsWith("/member")?"member":"admin");
 const result={
  issue:{id,recipient:fixtureAddresses.a,can_prepare_new_send:true},
  report:{state:"not_matched"},
  incoming_admin_receipts:[],
  incoming_destination_admin_view:{recipient:null,revision:0},
  incoming_destination_admin_set:{recipient:fixtureAddresses.a,revision:1},
 }[body.operation];
 assert.ok(result);
 return Response.json({data:result});
};
const base={site:"https://staging.siduoprotocol.com",enabled:true,publishableKey:"sb_publishable_fixture",actor:fixtureAddresses.a,fetcher};
const click=async(host,label)=>host.children.find(x=>x.tag==="button"&&x.textContent===label).onclick();
const contains=(host,s)=>host.children.some(x=>x.textContent?.includes(s)||contains(x,s));
mountShopIncomingPanel(member,{...base,enabled:false,scope:"member",sessionToken:()=>memberToken});
assert.equal(member.hidden,true);
const removeMember=mountShopIncomingPanel(member,{...base,scope:"member",sessionToken:()=>memberToken});
await click(member,"获取模拟指引");
await click(member,"复查错地址模拟凭证");
assert.equal(called.at(-1).body.hash,fixtureHashes.wrong);
assert.ok(contains(member,"凭证不匹配"));
const stale=member.children.find(x=>x.tag==="button"&&x.textContent==="获取模拟指引");
removeMember();
await stale.onclick();
assert.equal(called.length,2);
const removeAdmin=mountShopIncomingPanel(admin,{...base,scope:"admin",sessionToken:()=>adminToken,signMessage:async(message)=>{
 signatureCount++;assert.match(message,/Confirm SO collection destination/);return "0x"+"a".repeat(130);
}});
await click(admin,"读取模拟设置与台账");
assert.equal(signatureCount,0);
await click(admin,"设为模拟地址 A");
assert.equal(signatureCount,1);
assert.equal(called.find(x=>x.body.operation==="incoming_destination_admin_set").body.recipient,fixtureAddresses.a);
removeAdmin();
assert.equal(admin.children.length,0);
console.log("PASS staging shop mount: member receipt, read-only admin ledger, signed fixture config, teardown");
