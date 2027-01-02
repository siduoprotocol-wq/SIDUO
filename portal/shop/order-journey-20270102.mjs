// Optional UI adapter. Works on the already authorized and rendered cards only.
const statuses=Object.freeze({all:'全部',payment:'待付款',delivery:'待交付',receive:'待确认',settling:'结算中',done:'已完成',refund:'退款',closed:'已关闭',checking:'核验中'});
const roles=Object.freeze({all:'全部订单',buyer:'消费者',seller:'商家'});
const stateGroups={quoted:'checking',registration_pending:'checking',reserved:'checking',awaiting_payment:'payment',paid:'delivery',delivered:'receive',received:'settling',reviewed:'settling',credit_due:'settling',settled:'done',refund_requested:'refund',refund_reviewed:'refund',refunded:'refund',disputed:'refund',expired:'closed',expired_unpaid:'closed',cancelled:'closed'};
export function classifyOrder(o,actor,now=Math.floor(Date.now()/1000)){
 const role=o?.mode==='mixed_v4'?(['buyer','seller'].includes(o.role)?o.role:null):typeof actor==='string'&&/^0x[a-f0-9]{40}$/.test(actor)?o?.buyer===actor?'buyer':o?.seller===actor?'seller':null:null;
 const deadline=Number(o?.payUntil);
 let stage=Object.hasOwn(stateGroups,o?.state)?stateGroups[o.state]:'checking';
 if(['quoted','registration_pending','reserved','awaiting_payment'].includes(o?.state)&&Number.isSafeInteger(deadline)&&deadline>0&&deadline<=now)stage='checking';
 return{role,stage};
}
export async function loadOrderFeatureFlags(fetcher=fetch,endpoint='https://iboscmmfdiqrmahbeeqg.supabase.co',publishableKey){
 try{
  const res=await fetcher(endpoint+'/functions/v1/wallet-feature-controls',{method:'POST',headers:{apikey:publishableKey,'Content-Type':'application/json'},body:JSON.stringify({op:'public'}),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(2500)});
  if(!res.ok)return{statusFilter:false,roleFilter:false};const v=await res.json(),a=v?.features;
  if(!Array.isArray(a)||a.length>50||a.some(x=>typeof x?.key!=='string'||typeof x?.enabled!=='boolean')||new Set(a.map(x=>x.key)).size!==a.length)return{statusFilter:false,roleFilter:false};
  return{statusFilter:a.some(x=>x.key==='order_shortcuts'&&x.enabled===true),roleFilter:a.some(x=>x.key==='merchant_role_switch'&&x.enabled===true)};
 }catch{return{statusFilter:false,roleFilter:false};}
}
export function mountOrderJourney({host,pairs,actor,complete,statusFilter,roleFilter,alive=()=>host.isConnected,busy=()=>false,selection={role:'all',stage:'all'},onSelect=()=>{}}){
 if(!statusFilter&&!roleFilter||!alive())return null;
 const d=host.ownerDocument,e=(tag,t)=>{let q=d.createElement(tag);if(t!==undefined)q.textContent=t;return q};
 const bar=e('section');bar.className='card order-journey';const rolebar=e('div'),statebar=e('div'),hint=e('p');rolebar.className='row';statebar.className='row';hint.setAttribute('role','status');
 const items=pairs.map(({o,c})=>({c,...classifyOrder(o,actor)}));
 let role=roleFilter&&Object.hasOwn(roles,selection.role)?selection.role:'all',stage=statusFilter&&Object.hasOwn(statuses,selection.stage)?selection.stage:'all';
 const roleButtons={},stateButtons={};const roleMatches=i=>role==='all'||i.role===role;
 function hasWorkingFields(c){return c.contains?.(d.activeElement)||!!c.querySelector?.('details[open], [aria-busy="true"], button:disabled')||Array.from(c.querySelectorAll?.('input, textarea')??[]).some(x=>typeof x.value==='string'&&x.value.trim()&&x.type!=='checkbox'&&x.type!=='radio');}
 function apply(){
  if(!alive())return;
  let count=0,kept=0;
  for(const item of items){const match=roleMatches(item)&&(stage==='all'||item.stage===stage),working=hasWorkingFields(item.c);item.c.hidden=!match&&!working;if(match)count++;else if(working)kept++;}
  for(const [k,b] of Object.entries(roleButtons)){b.setAttribute('aria-pressed',String(k===role));const n=items.filter(i=>k==='all'||i.role===k).length;b.textContent=roles[k]+(complete?' '+n:'');}
  for(const [k,b] of Object.entries(stateButtons)){b.setAttribute('aria-pressed',String(k===stage));const n=items.filter(i=>roleMatches(i)&&(k==='all'||i.stage===k)).length;b.textContent=statuses[k]+(complete?' '+n:'');}
  hint.textContent=(complete?'本页 '+count+' 笔匹配订单':'部分订单来源暂未读取；不显示总数')+(kept?'。正在操作的订单保持可见。':'。')+(stage==='refund'?' 本分类仅含退款状态；其他售后工单请在对应订单内查看。':'');
  onSelect({role,stage});
 }
 function choose(k,v){if(!alive())return;if(busy()){hint.textContent='请等待当前订单操作结束再切换。';return;}if(k==='role')role=v;else stage=v;apply()}
 if(roleFilter)for(const [k,label] of Object.entries(roles)){const b=e('button',label);b.type='button';b.onclick=()=>choose('role',k);rolebar.append(b);roleButtons[k]=b}
 if(statusFilter)for(const [k,label] of Object.entries(statuses)){const b=e('button',label);b.type='button';b.onclick=()=>choose('stage',k);statebar.append(b);stateButtons[k]=b}
 bar.append(e('h3','订单快捷查询'),rolebar,statebar,hint);host.insertBefore(bar,pairs[0]?.c??null);apply();return{bar,apply};
}
