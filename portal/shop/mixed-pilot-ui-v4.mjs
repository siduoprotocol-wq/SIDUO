import {createMixedOfferController,mountMixedDirectCheckout} from './mixed-member-wallet-ui-v4.mjs?v=closed-reward-v4';
const U=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const G='100000000000000000',C='50000000000000000',W='50000000000000000';
export function isPilotStatus(s){const p=s?.pilot;return s?.status==='available'&&s.intakeAvailable===true&&s.executionAllowed===false&&U.test(p?.listingId??'')&&U.test(p?.requestId??'')&&U.test(p?.orderId??'')&&p.grossRaw===G&&p.creditRaw===C&&p.walletRaw===W}
export function makePilotOrder({status,getSession,api,storage,checkBalance,confirmUser}){
 if(!isPilotStatus(status))throw Error('单笔验收尚未开放');
 const initial=getSession(),ctl=createMixedOfferController({getSession,item:{id:status.pilot.listingId},api,storage,newId:()=>status.pilot.requestId});
 let busy=false;
 return async()=>{if(busy)return null;busy=true;try{
  const same=()=>getSession()?.token===initial?.token&&getSession()?.address===initial?.address;
  if(!same())throw Error('登录钱包已变化');
  const prior=ctl.resume();
  if(prior&&prior.request!==status.pilot.requestId)throw Error('原请求不同，请勿重试');
  if(prior?.submitted){if(prior.grossRaw!==G||prior.creditRaw!==C||prior.walletRaw!==W||prior.units!==1)throw Error('原单金额不符，请核验');const order=await ctl.reserve();if(order.orderId!==status.pilot.orderId)throw Error('原订单编号不符');return order;}
  const q=await ctl.quote({units:1,creditRaw:C});
  if(q.grossRaw!==G||q.creditRaw!==C||q.walletRaw!==W)throw Error('原报价不符');
  if(!(await checkBalance(W))?.enough)throw Error('钱包 SO 余额不足，未下单');
  if(!same())throw Error('登录钱包已变化');
  if(!await confirmUser('非公开专项验收：原价 0.1 SO，消费额度抵扣 0.05 SO，钱包实付 0.05 SO。仅创建一笔订单，确认？'))return null;
  if(!same())throw Error('登录钱包已变化');const order=await ctl.reserve();if(order.orderId!==status.pilot.orderId)throw Error('原订单编号不符');return order;
 }finally{busy=false}};
}
export function renderPilotOrder({host,status,getSession,api,provider,storage,checkBalance,onOpenOrder,confirmUser=window.confirm}){
 if(!isPilotStatus(status))return null;
 const doc=host.ownerDocument,card=doc.createElement('section');card.className='card';
 const put=(tag,s)=>{const e=doc.createElement(tag);e.textContent=s;card.append(e);return e;};
 put('h4','单笔非公开消费额度抵扣验收');put('p','原价 0.1 SO · 抵扣 0.05 SO · 钱包实付 0.05 SO');
 const b=put('button','创建本笔验收订单');b.type='button';const note=put('p','仅本指定会员可见，不影响普通商品。');
 const create=makePilotOrder({status,getSession,api,storage,checkBalance,confirmUser});
 b.onclick=async()=>{if(!card.isConnected)return;b.disabled=true;try{const order=await create();if(order&&card.isConnected)mountMixedDirectCheckout({host:card,created:order,api,provider,getSession,storage,onOpenOrder,confirmUser})}catch(e){note.textContent=String(e?.message??'原订单待核验，请勿重复下单')}finally{b.disabled=false}};
 host.append(card);return card;
}
