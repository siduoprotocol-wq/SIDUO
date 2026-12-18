import {createIncomingMemberPreviewClient} from "./member-preview-client.mjs";
import {incomingAdminPreviewClient} from "./admin-preview-client.mjs";
const stage="https://staging.siduoprotocol.com";
const address=n=>"0x"+n.repeat(40),hash=n=>"0x"+n.repeat(64);
export const fixtureAddresses=Object.freeze({a:address("4"),b:address("5")});
export const fixtureHashes=Object.freeze({correct:hash("6"),wrong:hash("9")});

// Receives only the active in-memory shop session. On logout or a different
// account the host destroys this mount; no credential is added to the DOM.
export function mountShopIncomingPanel(host,config){
 const {site,enabled,scope,sessionToken}=config;
 if(site!==stage||enabled!==true||!["member","admin"].includes(scope)||!sessionToken()){
  host.hidden=true;host.replaceChildren();return ()=>{};
 }
 const client=scope==="admin"?incomingAdminPreviewClient(config):
  createIncomingMemberPreviewClient({...config,fixtures:fixtureHashes});
 const d=host.ownerDocument;
 const E=(tag,text,parent=host)=>{
  const e=d.createElement(tag);if(text!==undefined)e.textContent=text;parent.append(e);return e;
 };
 host.replaceChildren();host.hidden=false;
 E("h2",scope==="admin"?"SO 模拟收款台账":"SO 模拟凭证");
 E("p","仅测试数据。请勿转账；不影响开店和上架。");
 const state=E("p",""),details=E("section"),result=E("p","");
 result.setAttribute("role","status");
 let disposed=false,busy=false,current=null,key=null,snapshot=null;
 const alive=()=>!disposed&&Boolean(sessionToken());
 const buttons=[];
 const errorText={INCOMING_COLLECTION_PAUSED:"新指引已暂停。",INCOMING_DESTINATION_CHANGED:"地址设置已变化，请重新读取后再操作。",TRY_LATER:"请求过快，请稍后重试。",MEMBER_SESSION_CHANGED:"会话已切换。"};
 function button(label,fn){
  const b=E("button",label);b.type="button";buttons.push(b);
  b.onclick=async()=>{
   if(busy||!alive())return;
   busy=true;buttons.forEach(x=>x.disabled=true);
   try{await fn();}
   catch(e){if(alive())result.textContent=errorText[e.message]||"测试接口暂不可用，请稍后重试。";}
   finally{busy=false;if(alive())buttons.forEach(x=>x.disabled=false);}
  };
  return b;
 }
 if(scope==="member"){
  function render(data){
   if(!alive())return;
   if(!Object.values(fixtureAddresses).includes(data?.recipient)||typeof data?.id!=="string")throw Error("INVALID_FIXTURE");
   current=data;
   state.textContent=(data.can_prepare_new_send?"模拟指引：":"历史模拟指引：")+data.recipient;
  }
  button("获取模拟指引",async()=>{key??=crypto.randomUUID();render(await client.issue(key));});
  button("恢复最近指引",async()=>{
   const rows=await client.recent();if(!alive())return;
   if(rows.length)render(await client.resume(rows[0].id));else state.textContent="没有模拟指引。";
  });
  for(const [scenario,label] of [["correct","复查正确模拟凭证"],["wrong","复查错地址模拟凭证"]]){
   button(label,async()=>{
    if(!current){result.textContent="请先获取或恢复模拟指引。";return;}
    const data=await client.reportFixture(current.id,scenario);if(!alive())return;
    result.textContent=({confirmed:"模拟到账已确认。",pending:"等待模拟确认，不入账。",not_matched:"凭证不匹配，不入账。"})[data.state]||"没有入账。";
   });
  }
 }else{
  async function refresh(){
   const [cfg,rows]=await Promise.all([client.read(),client.readReceipts()]);if(!alive())return;
   if(!(cfg.recipient===null||Object.values(fixtureAddresses).includes(cfg.recipient))||
      !Number.isSafeInteger(cfg.revision)||!Array.isArray(rows))throw Error("INVALID_FIXTURE");
   snapshot=cfg;
   state.textContent=cfg.recipient?"当前模拟地址："+cfg.recipient:"当前模拟收款已暂停。";
   details.replaceChildren();E("h3","已确认模拟到账："+rows.length+" 笔",details);
   for(const row of rows){
    if(!Object.values(fixtureAddresses).includes(row.recipient)||!Object.values(fixtureHashes).includes(row.tx_hash))continue;
    const list=E("dl",undefined,details);
    for(const [k,v] of [["发送钱包",row.sender],["模拟收款地址",row.recipient],["SO 数量",formatSO(row.amount_raw)],["交易哈希",row.tx_hash],["时间",row.block_time],["状态","已确认"]]){
     E("dt",k,list);E("dd",String(v),list);
    }
   }
  }
  button("读取模拟设置与台账",refresh);
  for(const [recipient,label] of [[fixtureAddresses.a,"设为模拟地址 A"],[fixtureAddresses.b,"设为模拟地址 B"],[null,"暂停模拟收款"]]){
   button(label,async()=>{
    if(!snapshot){result.textContent="请先读取当前模拟设置。";return;}
    await client.save({recipient,revision:snapshot.revision});if(!alive())return;
    await refresh();if(alive())result.textContent="模拟设置已更新。";
   });
  }
 }
 return ()=>{disposed=true;current=snapshot=null;host.hidden=true;host.replaceChildren();};
}
function formatSO(amount){
 if(typeof amount!=="string"||!/^\d{1,78}$/.test(amount))return "未知";
 const s=amount.padStart(19,"0"),f=s.slice(-18).replace(/0+$/,"");
 return s.slice(0,-18)+(f?"."+f:"")+" SO";
}
