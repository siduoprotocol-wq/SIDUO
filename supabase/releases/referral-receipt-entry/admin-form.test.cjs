const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
class E{
 constructor(tag=""){this.tag=tag;this.children=[];this.dataset={};this.textContent="";this.value="";}
 setAttribute(){}
 append(...x){this.children.push(...x);}
 replaceChildren(...x){this.children=x;}
 close(){}
}
const nodes=new Map(),el=id=>{if(!nodes.has(id))nodes.set(id,new E());return nodes.get(id);};
const document={getElementById:el,querySelectorAll:()=>[],createElement:tag=>new E(tag),createDocumentFragment:()=>new E("fragment")};
function find(root,fn){if(fn(root))return root;for(const x of root.children){const found=find(x,fn);if(found)return found;}}
const owner="0x"+"a".repeat(40),member="0x"+"b".repeat(40),inviteeId="67a0a76d-bd32-4c99-8ed3-511a0f07c555";
const tx="0x"+"c".repeat(64),draft={id:inviteeId,wallet_address:member,chain_id:56,status:"approved"};
let receiptEnabled=false,signs=0;const fetchCalls=[];
const windows={addEventListener(){},ethereum:{on(){},removeListener(){},async request({method}){
 if(method==="eth_accounts"||method==="eth_requestAccounts")return [owner];
 if(method==="eth_chainId")return "0x38";
 if(method==="personal_sign"){signs++;return "0x"+"9".repeat(130);}
 throw Error("Unexpected wallet method");
}}};
const src=fs.readFileSync(path.join(__dirname,"../../../portal/admin/admin.js"),"utf8");
vm.runInNewContext(src,{window:windows,document,location:{origin:"https://siduoprotocol.com"},URL,TextEncoder,AbortSignal,crypto,
 setTimeout:()=>1,clearTimeout:()=>{},fetch:async (url,req)=>{
  const b=JSON.parse(req.body);fetchCalls.push(b);
  if(b.action==="member_directory")return {ok:true,json:async()=>({result:[draft],receipt_verification:receiptEnabled,session:{token:"valid-session",expiresAt:Date.now()+180000}})};
  assert.equal(b.action,"reward_receipt_verify");
  assert.equal(b.session,"valid-session");
  assert.equal(Object.hasOwn(b,"signature"),false);
  assert.deepEqual(b.reward_receipt,{inviteeId,txHash:tx});
  return {ok:true,json:async()=>({result:{state:"recorded"},session:{token:"valid-session",expiresAt:Date.now()+180000}})};
 }});
const settle=async()=>{for(let i=0;i<4;i++)await new Promise(resolve=>setImmediate(resolve));};
(async()=>{
 el("member-search").onsubmit({preventDefault(){}});await settle();
 assert.equal(find(el("member-list"),x=>x.tag==="form"),undefined);
 receiptEnabled=true;el("member-search").onsubmit({preventDefault(){}});await settle();
 const form=find(el("member-list"),x=>x.tag==="form");
 assert.ok(form);const field=find(form,x=>x.tag==="input");
 field.value="not-a-hash";await form.onsubmit({preventDefault(){}});
 assert.equal(fetchCalls.length,2);
 field.value=tx.toUpperCase();await form.onsubmit({preventDefault(){}});
 assert.equal(fetchCalls.length,3);assert.equal(signs,1);
 assert.ok(find(form,x=>x.textContent==="凭证已核验并登记，不会再次发放。"));
 console.log("PASS: admin feature gate, hash form, one existing wallet sign-in and no transfer method");
})().catch(error=>{console.error(error);process.exitCode=1;});
