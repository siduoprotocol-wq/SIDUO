import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const self=process.argv[2]??"portal/member/member.js";
const origin=self==="portal/member/member.js"?"https://siduoprotocol.com":"https://staging.siduoprotocol.com";
const source=readFileSync(self,"utf8");
const account="0x"+"2".repeat(40);
const node=(dataset={})=>({dataset,options:[],hidden:false,disabled:false,value:"",textContent:"",
 setAttribute(){},removeAttribute(){},replaceChildren(){},focus(){this.focused=true;}});
const elements=new Map();
const el=id=>{if(!elements.has(id))elements.set(id,node());return elements.get(id);};
const nav=["account","assets","rewards","invites","benefits","messages","security"].map(k=>node({memberModule:k}));
const panels=nav.map(b=>node({memberSection:b.dataset.memberModule}));
const document={addEventListener(){},getElementById:el,createElement:()=>node(),head:{append(){}},
 querySelectorAll:q=>q==="[data-member-module]"?nav:q==="[data-member-section]"?panels:[],
 querySelector:q=>q==="[data-member-module=invites]"?nav[3]:null};
const env={document,location:{origin},window:{addEventListener(){}},clearTimeout(){},setTimeout(){}};
const suffix="})();";
assert.ok(source.trimEnd().endsWith(suffix));
runInNewContext(source.trimEnd().slice(0,-suffix.length)+`
 globalThis.testHarness={
  setStatus(status){
   address="${account}";session="synthetic-test-only";
   display({wallet:address,expires_at:Date.now()+10000,registration:{status,created_at:Date.now()}});
   render();
  },
  selectBenefits(){showMemberPage("benefits");},
  disconnect(){clear("test");}
 };
`+suffix,env);
assert.equal(el("member-benefits-granted").hidden,true);
assert.equal(el("member-benefits-restricted").hidden,true);
for(const status of ["pending","rejected"]){
 env.testHarness.setStatus(status);
 env.testHarness.selectBenefits();
 assert.equal(el("member-benefits-granted").hidden,true);
 assert.equal(el("member-benefits-restricted").hidden,false);
 el("member-benefits-invites").onclick();
 assert.equal(panels[4].hidden,false);
}
for(const status of ["approved","paid"]){
 env.testHarness.setStatus(status);
 env.testHarness.selectBenefits();
 assert.equal(el("member-benefits-granted").hidden,false);
 assert.equal(el("member-benefits-restricted").hidden,true);
 el("member-benefits-invites").onclick();
 assert.equal(panels[3].hidden,false);
 assert.equal(nav[3].focused,true);
}
env.testHarness.disconnect();
assert.equal(el("member-benefits-granted").hidden,true);
assert.equal(el("benefit-status").textContent,"");
console.log(origin+": status, privileges, invite navigation, logout pass");
