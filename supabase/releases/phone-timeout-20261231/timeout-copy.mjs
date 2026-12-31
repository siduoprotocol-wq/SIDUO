// Candidate only. Works with frozen per-order server notice; never performs or authorizes a transfer.
const labels={
 awaiting_verified_delivery:'等待商家完成服务并登记成功凭证',
 no_notice:'本订单未约定超时确认，请买家收到服务后手动确认',
 dispute_channel_unavailable:'售后通道暂不可用，自动处理暂停',
 timeout_paused:'自动确认暂停；仍可手动确认或申请售后',
 waiting_for_buyer:'商家已提交成功凭证，等待买家确认',
 timeout_ready_not_settled:'确认期已满，等待结算核验；尚未自动付款',
 manual_after_sale:'本单涉及售后，自动处理已停止',
 buyer_confirmed:'买家已确认收到，请按原结算流程办理',
 terminal:'本单已结束',
 verification_pending:'订单状态待核验，不会自动放款'
};
const safeStates=Object.keys(labels);
export function timeoutCopy(x,{now=Date.now,role='buyer',zone='Asia/Shanghai'}={}){
 if(!x||!safeStates.includes(x.state)||x.settlementAuthorized!==false||x.automaticPaymentEnabled!==false)return {title:labels.verification_pending,detail:'',canShowDeadline:false};
 const title=labels[x.state];let detail='';
 const due=Date.parse(x.dueAt??'');
 const hasDeadline=Number.isFinite(due)&&Number.isInteger(x.windowSeconds)&&x.windowSeconds>=86400&&x.windowSeconds<=604800;
 if(x.state==='waiting_for_buyer'){
  if(!hasDeadline)return {title:labels.verification_pending,detail:'',canShowDeadline:false};
  const left=Math.max(0,due-now());const mins=Math.ceil(left/60000);
  const end=new Intl.DateTimeFormat('zh-CN',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(due);
  detail='确认时限：'+end+'（北京时间） · 剩余'+Math.floor(mins/60)+'小时'+mins%60+'分钟。'+(role==='buyer'?'已实际收到请确认；未到账请申请售后。':'请勿再次充值；有争议请处理原单。');
 }
 return {title,detail,canShowDeadline:x.state==='waiting_for_buyer'&&hasDeadline};
}
export function renderTimeoutStatus(host,state,options={}){
 const d=host.ownerDocument,x=timeoutCopy(state,options),section=d.createElement('section'),title=d.createElement('p'),detail=d.createElement('p');
 title.textContent=x.title;section.append(title);if(x.detail){detail.textContent=x.detail;section.append(detail)}host.replaceChildren(section);return section;
}
