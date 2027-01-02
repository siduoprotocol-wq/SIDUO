const PHONE_RECIPIENT_CLOSED_BUILD=true; // Closed installation; explicit activation required.
const endpoint='https://iboscmmfdiqrmahbeeqg.supabase.co/functions/v1/wallet-phone-recipient';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,phone=/^\+[1-9][0-9]{7,14}$/;
const messages={SESSION_REQUIRED:'登录或钱包已变化，请重新登录商城。',DENIED:'当前订单暂不允许此操作。',RECIPIENT_TERMS_CHANGED:'充值面额或商品状态已变化，请刷新核对。',RECIPIENT_CONFLICT:'原请求的充值号码已锁定，请先核验原单。',RECIPIENT_EXPIRED:'原充值资料已过期，请核验原订单后重新开始。',INVALID:'请核对充值资料。',UNAVAILABLE:'充值服务暂未开放或无法核验。'};
// Normalize only known mainland China service numbers; no guessing other regions.
export function normalizePhoneNumber(value,region){
 const v=String(value??'').trim();
 if(region==='中国大陆'&&/^1[3-9][0-9]{9}$/.test(v))return '+86'+v;
 if(!phone.test(v))throw Error('请输入含国家区号的有效手机号，例如 +8613800000000。');
 if(region==='中国大陆'&&!/^\+861[3-9][0-9]{9}$/.test(v))throw Error('请填写有效的中国大陆手机号。');
 return v;
}
const el=(d,tag,t)=>{const e=d.createElement(tag);if(t!==undefined)e.textContent=t;return e};
const tell=e=>messages[e?.message]??'充值资料暂无法核验，请勿重复处理。';
export function makePhoneRecipientApi({getSession,provider,publishableKey,fetcher=fetch,privatePilotSetup=false,privatePilotCheckout=false,privatePilotOrders=false}){
 const checked=async(s)=>{if(!s||!['member','admin'].includes(s.role)||s.expiresAt<=Date.now()||!s.token||!provider?.request)throw Error('SESSION_REQUIRED');
 const [chain,accounts]=await Promise.all([provider.request({method:'eth_chainId'}),provider.request({method:'eth_accounts'})]);
 const n=getSession();if(chain!=='0x38'||String(accounts?.[0]??'').toLowerCase()!==s.address||!n||n.token!==s.token||n.address!==s.address||n.role!==s.role)throw Error('SESSION_REQUIRED')};
 return async b=>{if(PHONE_RECIPIENT_CLOSED_BUILD&&!((privatePilotSetup===true&&b?.op==='pilot_offer'&&Object.keys(b).length===1)||(privatePilotCheckout===true&&['requirements','prepare'].includes(b?.op))||(privatePilotOrders===true&&['summary','read','claim','complete'].includes(b?.op)))){if(b?.op==='summary')return [];throw Error('UNAVAILABLE')}const s=getSession();await checked(s);const r=await fetcher(endpoint,{method:'POST',headers:{apikey:publishableKey,'content-type':'application/json','x-siduo-shop-session':s.token},body:JSON.stringify(b),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(b.op==='summary'?4000:12000)});let j;try{j=await r.json()}catch{throw Error('UNAVAILABLE')}await checked(s);if(!r.ok)throw Error(messages[j.error]?j.error:'UNAVAILABLE');return j.result;};
}
export async function mountPhoneOffer({host,item,qty,api,alive=()=>host.isConnected}){
 const d=host.ownerDocument,box=el(d,'section'),status=el(d,'p','正在核对充值服务…');box.append(status);host.append(box);
 qty.value='1';qty.min='1';qty.max='1';qty.readOnly=true;
 let t;try{t=await api({op:'requirements',listingId:item.id})}catch{if(alive())status.textContent='充值服务暂未开放。';return null}
 if(!alive())return null;
 if(t?.kind!=='recharge'||t.targetKind!=='phone'||t.listingId!==item.id||t.ready!==true){status.textContent='此充值面额暂未开放购买。';return null}
 status.textContent='充值面额：'+t.label+[t.serviceRegion,t.operator].filter(Boolean).map(x=>' · '+x).join('');
 const input=el(d,'input');input.type='tel';input.inputMode='tel';input.autocomplete='off';input.maxLength=16;input.placeholder=t.serviceRegion==='中国大陆'?'请输入11位大陆手机号（自动补+86）':'+国家区号和手机号';
 const label=el(d,'label',t.serviceRegion==='中国大陆'?'充值手机号（大陆手机号自动加 +86）':'充值手机号（含国家区号）');label.append(input);box.append(label,el(d,'p','仅用于本单充值；付款核验、商家领取处理后才能读取。请仔细核对号码，不要填写验证码。'));
 const validate=()=>{const number=normalizePhoneNumber(input.value,t.serviceRegion);input.value=number;return number};return {validate,async prepare({request,units,asset}){if(!alive()||units!==1||!uuid.test(request??''))throw Error('请核对充值订单。');const number=validate();const r=await api({op:'prepare',listingId:item.id,requestId:request,qty:units,asset,listingRevision:t.listingRevision,groupRevision:t.groupRevision,phone:number});if(!alive()||input.value.trim()!==number||!['prepared','bound'].includes(r?.status))throw Error('充值资料或钱包已变化，请刷新核对。');return r;},clear(){input.value='';}};
}
export function attachPhoneOrder({host,orderId,viewerRole,api,alive=()=>host.isConnected,onRefresh=()=>{}}){
 if(!uuid.test(orderId??''))return;
 const d=host.ownerDocument,box=el(d,'section'),toggle=el(d,'button','话费充值资料与交付'),panel=el(d,'div');toggle.type='button';panel.hidden=true;box.className='merchant-orders-summary';box.append(toggle,panel);host.append(box);
 let busy=false;
 function note(s){panel.replaceChildren(el(d,'p',s))}
 async function show(){if(!alive()||panel.hidden||busy)return;busy=true;note('正在核验充值订单…');
 try{const x=await api({op:'read',orderId});if(!alive()||panel.hidden)return;if(x?.kind!=='recharge'||x.orderId!==orderId)throw Error('UNAVAILABLE');
  panel.replaceChildren(el(d,'p','充值面额：'+x.terms.label),el(d,'p','充值状态：'+({unclaimed:'待商家处理',claimed:'商家处理中',completed:'已登记实际充值'}[x.fulfillmentState]??'待核验')));
  if(typeof x.phone==='string'&&phone.test(x.phone))panel.append(el(d,'p','本单充值号码：'+x.phone));
  if(x.proof)panel.append(el(d,'p','充值服务商：'+x.proof.provider),el(d,'p','服务凭证：'+x.proof.receiptRef));
  if(viewerRole==='seller'&&x.paid&&!x.terminal&&!x.refund&&!x.delivered){
   if(x.fulfillmentState==='unclaimed'){const b=el(d,'button','领取本单充值任务');b.type='button';b.onclick=async()=>{if(busy||!alive())return;busy=true;b.disabled=true;try{await api({op:'claim',orderId});busy=false;await show()}catch(e){note(tell(e));busy=false;}};panel.append(b);}
   else if(x.fulfillmentState==='claimed'&&uuid.test(x.claimId??'')){
    const provider=el(d,'input'),receipt=el(d,'input');provider.placeholder='实际充值服务商';provider.maxLength=60;receipt.placeholder='真实充值成功凭证号';receipt.maxLength=150;
    const submit=el(d,'button','登记真实充值成功');submit.type='button';submit.onclick=async()=>{if(busy||!alive()||!provider.value.trim()||!receipt.value.trim())return;if(!window.confirm('确认该号码已实际充值成功，并已核对充值面额？请勿再次充值同一订单。'))return;busy=true;submit.disabled=true;
     try{await api({op:'complete',orderId,claimId:x.claimId,provider:provider.value.trim(),receiptRef:receipt.value.trim()});provider.value=receipt.value='';panel.replaceChildren();await onRefresh()}catch(e){note(tell(e))}finally{busy=false}};
    panel.append(el(d,'p','请先通过实际运营商或充值渠道完成本单，核对成功凭证后再登记。若运营商超时或结果未知，请保留原充值流水号并查询原单；未确认成功前不要重充、登记成功或结算。明确失败请从售后入口处理。'),provider,receipt,submit);
   }
  }
 }catch(e){if(alive()&&!panel.hidden)note(tell(e))}finally{busy=false}}
 toggle.onclick=()=>{panel.hidden=!panel.hidden;panel.replaceChildren();if(!panel.hidden)void show()};
}
