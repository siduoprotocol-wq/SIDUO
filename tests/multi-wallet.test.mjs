import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

function makeWallet(address) {
  const calls=[],listeners=new Map();
  return {calls,listeners,on:(t,fn)=>listeners.set(t,fn),removeListener:(t,fn)=>{ if(listeners.get(t)===fn)listeners.delete(t); },
    async request({method}){calls.push(method);if(method==="eth_chainId")return "0x38";if(method==="personal_sign")throw Object.assign(new Error("cancelled"),{code:4001});return [address];}};
}
function fakeNode() {
  return { value:"", options:[], events:{}, dataset:{}, classList:{add(){}},
    append(n){this.options.push(n);},addEventListener(name,fn){this.events[name]=fn;},
    removeEventListener(){},replaceChildren(){},close(){},focus(){} };
}
async function setup(page) {
  const gateway=new EventTarget(),a=makeWallet("0x"+"a".repeat(40)),b=makeWallet("0x"+"b".repeat(40));
  const nodes=new Map(); const el=name=>{if(!nodes.has(name))nodes.set(name,fakeNode());return nodes.get(name);};
  const window={ethereum:a,addEventListener:gateway.addEventListener.bind(gateway),dispatchEvent:gateway.dispatchEvent.bind(gateway)};
  const emit=(name,p)=>gateway.dispatchEvent(new CustomEvent("eip6963:announceProvider",{detail:{info:{name},provider:p}}));
  gateway.addEventListener("eip6963:requestProvider",()=>{emit("Test extension A",a);emit("Test extension B",b);emit("Duplicate",a);});
  const location=new URL("https://staging.siduoprotocol.com/register.html#invite="+"f".repeat(64)), replaced=[];
  const ctx={Event,URL,crypto,TextEncoder,AbortSignal,setTimeout(){},clearTimeout(){},window,location,history:{state:null,replaceState(_a,_b,c){replaced.push(c);}},
    document:{getElementById:el,addEventListener(){},createElement:fakeNode,head:{append(){}}},fetch:async()=>{throw new Error("no external backend in this test");}};
  const read=p=>readFile(new URL(p,import.meta.url),"utf8");
  vm.runInNewContext(await read("../wallet-picker.js"),ctx);
  const script=(await read(page)).replace("const config = null;",'const config = {siteKey:"mock",endpoint:"https://test.invalid",publishableKey:"mock"};');
  vm.runInNewContext(script,ctx);
  const choose=i=>{el("walletPicker").value=el("walletPicker").options[i].value;el("walletPicker").events.change();};
  return {a,b,el,window,choose,replaced};
}

test("registration chooses a non-default wallet and clears old wallet on change",async()=>{
  const x=await setup("../registration.js");
  assert.equal(x.el("walletPicker").options.length,2);
  assert.ok(x.el("walletPicker").options[1].textContent.includes("extension B"));
  assert.deepEqual(x.a.calls,[]); assert.deepEqual(x.b.calls,[]);
  assert.equal(x.el("inviteCode").value,"f".repeat(64));
  x.choose(1);
  assert.equal(x.el("inviteCode").value,"f".repeat(64));
  await x.el("connectBtn").events.click();
  assert.equal(x.el("wallet").value,"0x"+"b".repeat(40));
  assert.ok(x.b.calls.includes("eth_requestAccounts"));
  assert.deepEqual(x.a.calls,[]);
  x.choose(0);
  assert.equal(x.el("wallet").value,"");
  assert.equal(x.b.listeners.size,0);
  assert.equal(x.el("registerBtn").disabled,true);
  assert.deepEqual(x.replaced,["/register.html"]);
});

test("member login reads only the wallet selected by the user",async()=>{
  const x=await setup("../portal/member/member.js");
  x.choose(1);x.window.memberVerified("mock");
  await x.el("login").onclick();
  assert.ok(x.b.calls.includes("eth_requestAccounts"));
  assert.deepEqual(x.a.calls,[]);
});

test("admin signs only with the selected wallet, not the default wallet",async()=>{
  const x=await setup("../portal/admin/admin.js");
  x.choose(1);
  await x.el("load").onclick();
  assert.ok(x.b.calls.includes("personal_sign"));
  assert.deepEqual(x.a.calls,[]);
});

test("legacy fallback stays selectable without initiating account access",async()=>{
  const gateway=new EventTarget(),select=fakeNode(),fallback=makeWallet("0x"+"e".repeat(40));
  const window={ethereum:fallback,addEventListener:gateway.addEventListener.bind(gateway),dispatchEvent:gateway.dispatchEvent.bind(gateway)};
  const pickerCode=await readFile(new URL("../wallet-picker.js",import.meta.url),"utf8");
  vm.runInNewContext(pickerCode,{window,Event,document:{createElement:fakeNode}});
  const access=window.SIDUOWalletPicker.create(select);
  assert.equal(access.current(),undefined);
  assert.equal(select.options.length,1);
  select.value=select.options[0].value;
  assert.equal(access.current(),fallback);
  assert.deepEqual(fallback.calls,[]);
});
