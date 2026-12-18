import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {setTimeout as delay} from "node:timers/promises";
import {fileURLToPath} from "node:url";

const local="http://127.0.0.1:4184";
const server=spawn(process.execPath,[fileURLToPath(new URL("open-local-preview.mjs",import.meta.url))],
 {env:{...process.env,PORT:"4184"},stdio:["ignore","pipe","inherit"]});
const deadline=globalThis.setTimeout(()=>server.kill(),15000);
class Element{
 constructor(tag){this.tag=tag;this.children=[];this.textContent="";this.disabled=false;this.listeners={};}
 append(el){this.children.push(el);}
 get value(){return this._value??(this.tag==="select"?this.children[0]?.value:undefined);}
 set value(v){this._value=v;}
 replaceChildren(){this.children=[];}
 addEventListener(name,fn){this.listeners[name]=fn;}
 setAttribute(){}
}
try{
 const [output]=await once(server.stdout,"data");
 assert.equal(output.toString().trim(),local);
 async function mount(path){
  const markup=await (await fetch(local+path)).text();
  const source=markup.split('<script type="module">')[1].split("</script>")[0];
  const elements=Object.fromEntries(["#heading","#status","#view"].map(id=>[id,new Element("section")]));
  const {default:vm}=await import("node:vm");
  const context=vm.createContext({location:{pathname:path},crypto,
   document:{createElement:t=>new Element(t),querySelector:id=>elements[id]},
   fetch:(p,init)=>fetch(local+p,{...init,headers:{...init.headers,origin:local}})});
  await vm.runInContext("(async()=>{"+source+"})()",context);
  const view=elements["#view"],status=()=>elements["#status"].textContent;
  const click=async(label)=>{
   const b=view.children.find(x=>x.tag==="button"&&x.textContent===label);
   assert.ok(b&&!b.disabled,label);await b.listeners.click();await delay(0);
  };
  const flatten=el=>[el.textContent,...el.children.flatMap(flatten)].join(" ");
  return {click,status,flatten:()=>flatten(view),select:value=>{view.children.find(x=>x.tag==="select").value=value;},
   disabled:label=>view.children.find(x=>x.tag==="button"&&x.textContent===label).disabled};
 }
 let member=await mount("/member"), admin=await mount("/admin");
 assert.equal(member.disabled("提交或复查凭证"),true);
 assert.match(admin.flatten(),/已确认到账：0 笔/);
 await member.click("获取演练指引");assert.match(member.status(),/收款已暂停/);
 await admin.click("设为测试钱包 A");assert.match(admin.flatten(),/当前模拟收款钱包：0x4{40}/);
 await member.click("获取演练指引");
 assert.match(member.flatten(),/模拟收款钱包：0x4{40}/);
 await member.click("提交或复查凭证");assert.match(member.status(),/等待模拟链上确认/);
 await admin.click("换成测试钱包 B");assert.match(admin.flatten(),/当前模拟收款钱包：0x5{40}/);
 member=await mount("/member");assert.match(member.status(),/已恢复原演练指引/);
 assert.match(member.flatten(),/模拟收款钱包：0x4{40}（历史指引，仅核验凭证）/);
 await admin.click("暂停新收款");assert.match(admin.flatten(),/当前收款已暂停/);
 await member.click("模拟链上确认");
 member.select("wrong");await member.click("提交或复查凭证");assert.match(member.status(),/拒绝入账/);
 await admin.click("刷新到账记录");assert.match(admin.flatten(),/已确认到账：0 笔/);
 member.select("correct");
 for(let i=0;i<2;i++){await member.click("提交或复查凭证");assert.match(member.status(),/已确认到账/);}
 await admin.click("刷新到账记录");assert.match(admin.flatten(),/已确认到账：1 笔/);assert.match(admin.flatten(),/2 SO/);assert.match(admin.flatten(),/收款钱包 0x4{40}/);
 console.log("PASS: executed actual page handlers over HTTP, restored original address, rejected wrong recipient, single administrator row");
}finally{
 clearTimeout(deadline);
 if(server.exitCode===null){const closed=once(server,"exit");server.kill();await closed;}
}
