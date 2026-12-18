const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const src=fs.readFileSync(process.argv[2],"utf8");
const wallet=()=>({request(){throw Error("no provider method during matching");},on(){},removeListener(){}});
function init(arr){
 const events=new Map(),select={value:"",append(){},addEventListener(){}};
 class Event{constructor(type){this.type=type}}
 const window={addEventListener:(n,f)=>events.set(n,f),dispatchEvent(event){
  if(event.type==="eip6963:requestProvider")for(const [w,rdns] of arr)events.get("eip6963:announceProvider")({detail:{provider:w,info:{name:"Wallet",rdns}}});
 }};
 vm.runInNewContext(src,{window,document:{createElement:()=>({})},Event});
 const picker=window.SIDUOWalletPicker.create(select,()=>{throw Error("no user change callback on reuse")});
 return {picker,select,events};
}
const a=wallet(),b=wallet();
let t=init([[a,"io.metamask"],[b,"app.phantom"]]);
assert.equal(t.picker.hintFor(a),"eip:io.metamask");
assert.equal(t.picker.matchHint("eip:io.metamask"),a);
assert.equal(t.picker.chooseKnown(b,"eip:io.metamask"),false);
assert.equal(t.picker.chooseKnown(a,"eip:io.metamask"),true);
assert.equal(t.picker.current(),a);
assert.equal(t.picker.matchHint("eip:app.phantom"),null);
t=init([[b,"app.phantom"],[a,"io.metamask"]]);
assert.equal(t.picker.matchHint("eip:io.metamask"),a,"discovery order does not choose the wallet");
t=init([[a,"io.metamask"],[b,"io.metamask"]]);
assert.equal(t.picker.matchHint("eip:io.metamask"),null,"duplicate identity needs manual choice");
t=init([[a,"io.metamask"],[a,"app.phantom"]]);
assert.equal(t.picker.hintFor(a),null,"provider with inconsistent hints is not selected");
assert.equal(t.picker.matchHint("eip:app.phantom"),null);
console.log("PASS: same provider across reordered discovery, manual priority, ambiguity fails closed, no wallet prompt.");
