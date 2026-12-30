const endpoint='https://iboscmmfdiqrmahbeeqg.supabase.co/functions/v1/wallet-mall-aftersale';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const allowedStates=new Set(['paid','delivered','received','reviewed','credit_due','settled','refund_requested','refund_reviewed','refunded']);
const cases={open:'待处理',reviewing:'审核处理中',closed:'工单已关闭',withdrawn:'工单已撤回'};
const kinds={refund_request:'退款诉求（仅工单）',return_request:'退货诉求（仅实物）',not_received:'未收到商品或服务',wrong_item:'商品不符',service_fault:'服务异常',complaint:'投诉与争议',other:'其他问题'};
const captions={open:'创建工单',reply:'补充情况',review:'开始处理',close:'关闭工单',reopen:'重新处理',withdraw:'撤回工单'};
const roles={buyer:'买家',seller:'商家',admin:'商城管理员'};
const errors={SESSION_REQUIRED:'登录已过期，请重新进入商城。',AFTERSALE_DENIED:'你无权操作此订单，或系统尚未核验付款。',AFTERSALE_INVALID:'请选择适用类型并检查填写内容。',AFTERSALE_CHANGED:'工单记录已更新，请刷新后重试。',AFTERSALE_EXISTS:'该订单已有工单，请刷新查看。',AFTERSALE_REQUEST_CONFLICT:'原提交状态待核实，请刷新后再试。'};
const e=(d,t,text)=>{const z=d.createElement(t);if(text!==undefined)z.textContent=text;return z};
const validText=x=>typeof x==='string'&&x.trim()&&[...x].length<=1000&&!/[\x00-\x1f\x7f]/.test(x);
const time=v=>{try{return new Date(v).toLocaleString();}catch{return ''}};
export function afterSaleOrder(o){
 const mode=o?.mode==='mixed_v4'?'mixed':'ordinary',id=mode==='mixed'?o?.orderId:o?.id;
 return uuid.test(id??'')&&allowedStates.has(o?.state)?{mode,order_id:id,fulfillment:o.fulfillment}:null;
}
export function makeAfterSaleApi({getSession,checkWallet,publishableKey,fetcher=fetch}){
 return async body=>{
  const s=getSession();if(!s||!['member','admin'].includes(s.role)||s.expiresAt<=Date.now()||!s.token)throw Error('SESSION_REQUIRED');
  await checkWallet();if(getSession()!==s)throw Error('SESSION_REQUIRED');
  const response=await fetcher(endpoint,{method:'POST',headers:{apikey:publishableKey,'content-type':'application/json','x-siduo-shop-session':s.token},body:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)});
  const j=await response.json();await checkWallet();if(getSession()!==s)throw Error('SESSION_REQUIRED');
  if(!response.ok)throw Error(j.error??'UNAVAILABLE');
  if(j.result?.financial_action!==false)throw Error('UNAVAILABLE');return j.result;
 };
}
function currentActions(c,role){
 if(c.state==='closed'||c.state==='withdrawn')return role==='admin'?['reopen']:[];
 if(role==='admin')return c.state==='open'?['reply','review','close']:['reply','close'];
 // server authorizes the actual initiator; UI has open event role (not wallet).
 return c.state==='open'&&c.events?.[0]?.role===role?['reply','withdraw']:['reply'];
}
export function mountAfterSale({host,order,refOverride,viewerRole,api,alive=()=>host.isConnected!==false,randomId=()=>crypto.randomUUID()}){
 const ref=refOverride&&viewerRole==='admin'&&['ordinary','mixed'].includes(refOverride.mode)&&uuid.test(refOverride.order_id??'')?{mode:refOverride.mode,order_id:refOverride.order_id}:afterSaleOrder(order);
 if(!ref||!Object.hasOwn(roles,viewerRole))return false;
 const d=host.ownerDocument,box=e(d,'section');box.className='merchant-orders-summary';const toggle=e(d,'button','售后与争议记录');toggle.type='button';
 const panel=e(d,'div');panel.hidden=true;box.append(toggle,panel);host.append(box);
 let busy=false,loaded=false,pending=null,c=null,statusNode;
 const samePayload=x=>pending&&JSON.stringify(pending.payload)===JSON.stringify(x);
 const fresh=()=>alive()&&!panel.hidden;
 function setStatus(t){if(fresh()&&statusNode)statusNode.textContent=t;}
 function form(actions,opening){
  const f=e(d,'form');f.className='listing-form';
  const sl=e(d,'select');for(const a of actions){const opt=e(d,'option',opening?kinds[a]:captions[a]);opt.value=a;sl.append(opt);}
  const caption=e(d,'label',opening?'售后类型':'处理操作');caption.append(sl);f.append(caption);
  const detail=e(d,'textarea'),l=e(d,'label','说明（1000字内，勿填写私钥、密码、验证码、地址或完整证件号码）');detail.maxLength=1000;l.append(detail);f.append(l);
  const more=e(d,'details'),sum=e(d,'summary','可选证据摘要（仅登记SHA-256，不上传文件）'),digestInput=e(d,'input');digestInput.maxLength=64;digestInput.placeholder='64位SHA-256摘要，可留空';more.append(sum,digestInput,e(d,'p','摘要仅用于后续核对，不能替代实际证据。'));f.append(more);
  const save=e(d,'button',opening?'提交售后工单（不退款）':'提交处理记录（不退款）');save.type='submit';f.append(save);
  f.onsubmit=async ev=>{ev.preventDefault();if(busy||!fresh())return;const note=detail.value.trim(),evidence=digestInput.value.trim().toLowerCase()||null;
   if(!actions.includes(sl.value)||!validText(note)||evidence!==null&&!/^[a-f0-9]{64}$/.test(evidence)){setStatus('请检查填写内容。');return;}
   const payload={op:opening?'open':sl.value,mode:ref.mode,order_id:ref.order_id,category:opening?sl.value:null,detail:note,evidence_digest:evidence,expected:opening?0:c.revision};
   if(!samePayload(payload))pending={requestId:randomId(),payload};
   busy=true;save.disabled=true;setStatus('正在保存工单记录…');
   try{const result=await api({...payload,request_id:pending.requestId});if(!fresh())return;
    if(result.mode!==ref.mode||result.order_id!==ref.order_id||result.financial_action!==false)throw Error('UNAVAILABLE');
    pending=null;c=result;render();
   }catch(err){if(fresh()){setStatus(errors[err.message]??'未确认保存，可用相同内容重试；不要重复提交不同请求。');}}finally{busy=false;if(fresh())save.disabled=false;}
  };return f;
 }
 function render(){
  if(!fresh())return;
  statusNode=e(d,'p');statusNode.setAttribute('role','status');
  const head=e(d,'p','仅记录售后诉求，不提交链上退款、不冻结资金、不改变原有订单。需要未收货退款时，使用原有「申请原单退款」入口并由本人确认。');
  const refresh=e(d,'button','刷新售后记录');refresh.type='button';refresh.onclick=()=>{if(!busy)void read();};panel.replaceChildren(head,refresh,statusNode);
  if(c?.status==='not_found'){
   if(viewerRole==='admin'){panel.append(e(d,'p','本订单暂无售后工单。'));return;}
   const options=viewerRole==='seller'?['complaint','other']:Object.keys(kinds).filter(k=>ref.fulfillment==='physical'||k!=='return_request');
   panel.append(form(options,true));return;
  }
  if(!c||!Object.hasOwn(cases,c.state)||c.role!==viewerRole||!Array.isArray(c.events)||!Object.hasOwn(kinds,c.category)){setStatus('售后记录暂不可读取。');return;}
  panel.append(e(d,'h3',kinds[c.category]+' · '+cases[c.state]));
  for(const ev of c.events){const row=e(d,'article');row.className='card';row.append(e(d,'p',(roles[ev.role]??'')+' · '+(captions[ev.action]??'')+' · '+time(ev.created_at)),e(d,'p',ev.detail));if(ev.evidence_digest)row.append(e(d,'p','证据摘要：'+ev.evidence_digest));panel.append(row);}
  const actions=currentActions(c,viewerRole);if(actions.length)panel.append(form(actions,false));
 }
 async function read(){if(busy||!fresh())return;busy=true;panel.replaceChildren(e(d,'p','正在读取售后记录…'));try{const x=await api({op:'read',mode:ref.mode,order_id:ref.order_id});if(!fresh())return;if(x.status!=='not_found'&&(x.mode!==ref.mode||x.order_id!==ref.order_id))throw Error('UNAVAILABLE');c=x;loaded=true;render();}catch(err){if(fresh()){const retry=e(d,'button','重试读取');retry.type='button';retry.onclick=()=>void read();panel.replaceChildren(e(d,'p',errors[err.message]??'售后暂不可用。'),retry);}}finally{busy=false;}}
 toggle.onclick=()=>{if(!alive())return;panel.hidden=!panel.hidden;if(panel.hidden){toggle.textContent='售后与争议记录';return;}toggle.textContent='收起售后记录';if(!loaded)void read();else render();};return true;
}


export function mountAfterSaleQueue({host,api,alive=()=>host.isConnected!==false}){
 const d=host.ownerDocument,box=e(d,'section');box.className='merchant-orders-summary';
 const toggle=e(d,'button','售后工单管理');toggle.type='button';
 const panel=e(d,'div');panel.hidden=true;box.append(toggle,panel);host.append(box);let busy=false;
 toggle.onclick=async()=>{
  if(busy||!alive())return;panel.hidden=!panel.hidden;if(panel.hidden)return;
  busy=true;toggle.disabled=true;panel.replaceChildren(e(d,'p','正在读取已登记的售后工单…'));
  try{const r=await api({op:'list'});if(!alive()||panel.hidden)return;
   if(r?.financial_action!==false||!Array.isArray(r.cases))throw Error('UNAVAILABLE');
   panel.replaceChildren(e(d,'p','工单处理与资金审核分离。工单关闭不代表已退款或结算。'));
   if(!r.cases.length){panel.append(e(d,'p','暂无售后工单。'));return}
   for(const v of r.cases){if(!uuid.test(v.order_id??'')||!['ordinary','mixed'].includes(v.mode)||!Object.hasOwn(kinds,v.category)||!Object.hasOwn(cases,v.state))continue;
    const card=e(d,'article');card.className='card';card.append(e(d,'h4',v.order_id.slice(0,8)+' · '+kinds[v.category]),e(d,'p',cases[v.state]+' · '+time(v.updated_at)));
    panel.append(card);mountAfterSale({host:card,refOverride:{mode:v.mode,order_id:v.order_id},viewerRole:'admin',api,alive:()=>alive()&&!panel.hidden&&card.isConnected});
   }
  }catch(err){if(alive()&&!panel.hidden)panel.replaceChildren(e(d,'p',errors[err.message]??'暂时无法读取售后工单，请稍后刷新。'))}
  finally{busy=false;if(alive())toggle.disabled=false;}
 };
}
