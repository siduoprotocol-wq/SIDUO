import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";

const load=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
class Node extends EventTarget{
 constructor(){super();this.value="";this.options=[];this.dataset={};}
 append(x){this.options.push(x);}
}
const els=new Map();
const el=k=>{if(!els.has(k))els.set(k,new Node());return els.get(k);};
const sel=el("memberWalletPicker");sel.append(new Node());
const w=new EventTarget(),doc=Object.assign(new EventTarget(),{getElementById:el,createElement:()=>new Node(),head:new Node()});
const requests=[];
const wallet=name=>({on(){},removeListener(){},request({method}){requests.push([name,method]);throw Object.assign(Error(),{code:4001});}});
const metamask=wallet("default"), trust=wallet("trust"), another=wallet("announced");
const context=vm.createContext({window:w,document:doc,Event,queueMicrotask,clearTimeout,
 location:{origin:"https://siduoprotocol.com",host:"siduoprotocol.com"},
 fetch:()=>{throw Error("Mock: no network expected");}});
vm.runInContext(load("wallet-picker.js"),context);
vm.runInContext(load("portal/member/member.js"),context);
w.memberVerified("test-fixture-captcha-token");
assert.equal(el("login").disabled,true);
assert.equal(el("memberWalletMissing").hidden,false);
w.trustwallet={ethereum:trust};w.dispatchEvent(new Event("ethereum#initialized"));
await Promise.resolve();
assert.equal(sel.options.length,2);
assert.equal(sel.options[1].textContent,"Trust Wallet · 1");
assert.equal(el("memberWalletMissing").hidden,true);
assert.equal(el("login").disabled,false);
w.ethereum=metamask;w.dispatchEvent(new Event("focus"));
w.dispatchEvent(Object.assign(new Event("eip6963:announceProvider"),{detail:{provider:another,info:{name:"Another compatible wallet"}}}));
await Promise.resolve();
assert.equal(sel.options.length,4);
assert.deepEqual(requests,[]);
sel.value=sel.options[3].value;sel.dispatchEvent(new Event("change"));
assert.equal(el("login").disabled,true);
w.memberVerified("test-fixture-captcha-token");
await el("login").onclick();
assert.deepEqual(requests,[["announced","eth_requestAccounts"]]);
assert.equal(el("memberNotice").textContent,"已取消钱包操作。");
for(const page of ["member","shop"]){
 const html=load("portal/"+page+"/index.html");
 assert.ok(html.includes('href="https://link.metamask.io/dapp/siduoprotocol.com/portal/'+page+'/"'));
 assert.ok(html.includes("Trust Wallet"));
}
console.log("PASS: no-wallet, delayed Trust Wallet, multiple providers and explicit connection of selected wallet");
