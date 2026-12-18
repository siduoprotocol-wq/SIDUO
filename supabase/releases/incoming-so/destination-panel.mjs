// Configuration panel candidate. Supply an authenticated admin API; do not
// authorize production access based on page state or visibility of this panel.
const ADDRESS=/^0x[0-9a-fA-F]{40}$/;
const ZERO=/^0x0{40}$/i;
const validSnapshot=x=>x && Number.isSafeInteger(x.revision) && x.revision>=0 &&
 (x.recipient===null || (typeof x.recipient==="string" && ADDRESS.test(x.recipient) && !ZERO.test(x.recipient)));
const E=(d,tag,label)=>{const el=d.createElement(tag);if(label!==undefined)el.textContent=label;return el;};
export function mountDestinationPanel(host,{read,save}){
 const d=host.ownerDocument, section=E(d,"section");
 const title=E(d,"h2","SO 收款钱包");
 const about=E(d,"p","BNB Smart Chain · SO 单独收款，与开店和上架资格无关。");
 const now=E(d,"p"), status=E(d,"p"), form=E(d,"form"), label=E(d,"label","新收款钱包公开地址");
 const address=E(d,"input"), next=E(d,"button","核对地址"), pause=E(d,"button","暂停收款");
 const confirmBox=E(d,"div"), summary=E(d,"p"), yes=E(d,"button","确认变更"), no=E(d,"button","返回修改"), refresh=E(d,"button","刷新当前设置");
 let snapshot=null, prepared=null, busy=false;
 address.name="recipient";address.autocomplete="off";address.spellcheck=false;address.maxLength=42;
 label.append(address);
 status.setAttribute("role","status");
 confirmBox.hidden=true;
 for(const b of [pause,yes,no,refresh])b.type="button";
 form.append(label,next,pause,refresh);
 confirmBox.append(summary,yes,no);
 section.append(title,about,now,form,confirmBox,status);
 host.replaceChildren(section);
 const updateControls=()=>{
  address.disabled=busy||!snapshot||Boolean(prepared);
  next.disabled=address.disabled;pause.disabled=address.disabled||!snapshot?.recipient;
  refresh.disabled=busy;yes.disabled=busy;no.disabled=busy;
  now.textContent=snapshot ? snapshot.recipient ? "当前收款钱包："+snapshot.recipient : "当前状态：未设置收款地址" : "当前设置未加载";
 };
 function clear(){prepared=null;confirmBox.hidden=true;updateControls();}
 async function load(message=""){
  if(busy)return;
  busy=true;clear();
  try{const data=await read();if(!validSnapshot(data))throw Error();snapshot=data;status.textContent=message;}
  catch{snapshot=null;status.textContent="暂时无法读取设置，不能保存。";}
  finally{busy=false;updateControls();}
 }
 function prepare(value){
  if(busy||!snapshot||prepared)return;
  if(value===snapshot.recipient){status.textContent="地址未变，不需要重新保存。";return;}
  prepared={recipient:value,revision:snapshot.revision};
  summary.textContent=value ? "请核对完整地址。后续收款将发往："+value : "暂停后，不再向会员提供新的收款地址。";
  status.textContent="";confirmBox.hidden=false;updateControls();no.focus();
 }
 form.addEventListener("submit",e=>{
  e.preventDefault();
  const value=address.value.trim();
  if(!ADDRESS.test(value)||ZERO.test(value)){status.textContent="请输入有效的 BNB Smart Chain 公开钱包地址。";return;}
  prepare(value.toLowerCase());
 });
 pause.onclick=()=>prepare(null);
 no.onclick=()=>{clear();address.focus();};
 refresh.onclick=()=>void load();
 yes.onclick=async()=>{
  if(busy||!prepared)return;
  const payload=prepared;
  busy=true;updateControls();
  try{
   const data=await save(payload);
   if(!validSnapshot(data)||data.recipient!==payload.recipient||data.revision!==payload.revision+1)throw Error("UNCONFIRMED");
   snapshot=data;address.value="";status.textContent=data.recipient?"已保存收款钱包。":"已暂停收款。";
  }catch(err){
   if(err?.message==="INCOMING_DESTINATION_CHANGED"){
    busy=false;await load("设置已被更新，请核对当前地址后再保存。");return;
   }
   // A lost response does not establish whether a write occurred.
   busy=false;await load("未能确认本次变更，请核对当前设置。");return;
  }finally{
   busy=false;clear();
  }
 };
 void load();
}
