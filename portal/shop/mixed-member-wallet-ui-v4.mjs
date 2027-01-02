// Browser candidate. No automatic signing. Every action requires an explicit user click.
// This is not published/activated; normal SO/USDT/USDC checkout remains untouched.
const SO='0x0cd87a7812ea5e9b87a4b9fb7aa516d509673e3f',REGISTRY='0x5f39e24f5be26f9f953c5e0828fe040d3663428f';
const A=/^0x[0-9a-f]{40}$/,H=/^0x[0-9a-f]{64}$/,U=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const raw=/^(0|[1-9][0-9]{0,38})$/,must=(x,m)=>{if(!x)throw Error(m)},word=x=>BigInt(x).toString(16).padStart(64,'0');
const norm=x=>String(x).toLowerCase();
const addressWord=x=>x.slice(2).padStart(64,'0');
const receiptKind={pay_exact:'order_payment',accept_delivery:'delivery_accepted',request_refund:'refund_requested'};
const zero='0x'+'0'.repeat(64);
export function amountRaw(s){
 must(typeof s==='string'&&/^(0|[1-9][0-9]{0,20})(\.[0-9]{1,18})?$/.test(s),'请输入有效额度');
 const [w,f='']=s.split('.');return String(BigInt(w)*10n**18n+BigInt(f.padEnd(18,'0')));
}
export function formatAmount(x){must(typeof x==='string'&&raw.test(x),'金额错误');const p=x.padStart(19,'0'),f=p.slice(-18).replace(/0+$/,'');return p.slice(0,-18)+(f?'.'+f:'')}
export async function verifyMemberWalletPlan({provider,actor,orderId,plan,action}){
 must(plan?.mode==='mixed_v4'&&plan.orderId===orderId&&plan.action===action&&plan.asset==='SO'&&plan.executionAllowed===false&&plan.registry===REGISTRY&&plan.token===SO&&A.test(plan.vault)&&A.test(plan.seller)&&H.test(plan.orderKey)&&H.test(plan.snapshotHash)&&raw.test(plan.walletRaw)&&raw.test(plan.creditRaw)&&raw.test(plan.grossRaw)&&BigInt(plan.grossRaw)===BigInt(plan.walletRaw)+BigInt(plan.creditRaw),'原订单金额待核验');
 const t=plan.walletPlan;must(t&&t.chainId===56&&t.from===actor&&t.value==='0x0'&&typeof t.data==='string','钱包交易待核验');
 const chain=await provider.request({method:'eth_chainId'}),accounts=await provider.request({method:'eth_accounts'});
 must(chain==='0x38'&&norm(accounts?.[0])===actor,'请切换到原会员钱包及BNB链');
 const call=async(to,data)=>norm(await provider.request({method:'eth_call',params:[{to,data},'latest']}));
 const vault=await call(REGISTRY,'0xf8a8a076'+plan.orderKey.slice(2));must(/^0x[0-9a-f]{64}$/.test(vault)&&'0x'+vault.slice(-40)===plan.vault,'专属付款合约待核验');
 const terms=await call(plan.vault,'0xd5025625');must(/^0x[0-9a-f]{512}$/.test(terms),'付款合约条款待核验');const w=terms.slice(2).match(/.{64}/g);
 must('0x'+w[0]===plan.orderKey&&'0x'+w[1].slice(-40)===actor&&'0x'+w[2].slice(-40)===plan.seller&&BigInt('0x'+w[3])===BigInt(plan.walletRaw)&&BigInt('0x'+w[5])===BigInt(plan.payUntil)&&BigInt('0x'+w[6])===BigInt(plan.deliverUntil)&&'0x'+w[7]===plan.snapshotHash,'付款金额或订单身份不一致');
 const status=BigInt(await call(plan.vault,'0x200d2ed2'));
 if(plan.status==='approve_exact'){
  must(action==='pay'&&status===0n&&t.to===SO&&t.data==='0x095ea7b3'+addressWord(plan.vault)+word(plan.walletRaw),'授权必须等于本单实际应付');
 }else if(plan.status==='pay_exact'){
  must(action==='pay'&&status===0n&&t.to===plan.vault&&t.data==='0x1b9265b8','仅允许本单付款');
 }else if(plan.status==='accept_delivery'){
  must(action==='accept'&&status===1n&&t.to===plan.vault&&/^0x0bd58917[0-9a-f]{64}$/.test(t.data),'原单确认交付待核验');
 }else if(plan.status==='request_refund'){
  must(action==='refund'&&status===1n&&t.to===plan.vault&&t.data==='0xd5cef133','原单退款待核验');
 }else throw Error('当前没有可签名的操作');
 return {from:actor,to:t.to,data:t.data,value:'0x0'};
}
export function createMixedWalletClient({provider,getSession,memberApi,storage=localStorage}){
 const initial=getSession(),actor=norm(initial?.address),session=()=>{const s=getSession();must(s?.token===initial?.token&&norm(s.address)===actor&&A.test(actor),'登录已变化');return s};
 const key=(id,k)=>'siduo:mixed:v4:'+actor+':'+id+':'+k;
 const get=(id,k)=>{try{return JSON.parse(storage.getItem(key(id,k))??'null')}catch{return {unknown:true}}};
 const set=(id,k,v)=>storage.setItem(key(id,k),JSON.stringify(v));
 const clear=(id,k)=>storage.removeItem(key(id,k));
 async function reconcile(id,k,record){if(record?.hash&&H.test(record.hash)&&receiptKind[k]){await memberApi({op:'receipt',order:id,kind:receiptKind[k],tx_hash:record.hash});return {status:'submitted_original',txHash:record.hash};}return {status:'reconcile_required'};}
 return {async state(id,action){session();return memberApi({op:'wallet',order:id,action});},
 async act(id,action,confirmUser){
  session();must(U.test(id)&&['pay','accept','refund'].includes(action)&&typeof confirmUser==='function','操作无效');
  const other=action==='accept'?'request_refund':action==='refund'?'accept_delivery':null;if(other&&get(id,other))return reconcile(id,other,get(id,other));
  const priorPay=get(id,'pay_exact');if(action==='pay'&&priorPay)return reconcile(id,'pay_exact',priorPay);
  const plan=await memberApi({op:'wallet',order:id,action});session();
  if(!plan?.walletPlan)return {status:plan?.status??'not_ready'};
  const k=plan.status,old=get(id,k);
  if(old)return reconcile(id,k,old);
  if(k==='pay_exact')clear(id,'approve_exact'); // same original order; finalized exact allowance already verified
  const tx=await verifyMemberWalletPlan({provider,actor,orderId:id,plan,action});session();
  if(!await confirmUser({action,status:k,walletRaw:plan.walletRaw}))return {status:'cancelled_by_user'};
  session();must(await provider.request({method:'eth_chainId'})==='0x38'&&norm((await provider.request({method:'eth_accounts'}))?.[0])===actor,'钱包已切换');set(id,k,{pending:true,at:Date.now()});
  try{
   const hash=norm(await provider.request({method:'eth_sendTransaction',params:[tx]}));
   must(H.test(hash),'钱包原交易状态待核验');set(id,k,{hash,at:Date.now()});
   if(receiptKind[k])try{await memberApi({op:'receipt',order:id,kind:receiptKind[k],tx_hash:hash})}catch{}
   return {status:'submitted_original',txHash:hash};
  }catch(e){if(e?.code===4001){clear(id,k);return {status:'cancelled_by_user'}}return {status:'reconcile_required'}}
 },
 async reconcile(id,k){session();return reconcile(id,k,get(id,k));}
 };
}
export function createMixedOfferController({getSession,item,api,storage=localStorage,newId=()=>crypto.randomUUID(),beforeReserve}){
 const active=getSession(),actor=norm(active?.address),key='siduo:mixed-request:v4:'+actor+':'+item.id;
 const session=()=>{const s=getSession();must(s?.token===active?.token&&norm(s.address)===actor,'登录状态已变化');return s};
 let last=null;
 return {async status(){session();return api({op:'status'})},
 async quote({units,creditRaw}){session();must(Number.isSafeInteger(units)&&units>=1&&units<=100&&raw.test(creditRaw)&&BigInt(creditRaw)>0n,'请输入抵扣额度');
  let p;try{p=JSON.parse(storage.getItem(key)??'null')}catch{}
  if(p?.submitted)throw Error('已有原订单待核验，请先处理原订单');
  const request=p&&p.units===units&&p.creditRaw===creditRaw&&U.test(p.request)?p.request:newId();
  must(U.test(request),'订单请求无效');const q=await api({op:'preview',listing:item.id,request,units,credit_raw:creditRaw});session();
  must(q?.status==='preview'&&q.creditRaw===creditRaw&&raw.test(q.grossRaw)&&raw.test(q.walletRaw)&&BigInt(q.grossRaw)===BigInt(q.walletRaw)+BigInt(q.creditRaw),'报价待核验');
  last={request,units,creditRaw,grossRaw:q.grossRaw,walletRaw:q.walletRaw,submitted:false};storage.setItem(key,JSON.stringify(last));return q;
 },
 // reserve is invoked only after member sees and confirms exact gross/credit/wallet split.
 async reserve(){session();let p=last;try{p=p??JSON.parse(storage.getItem(key)??'null')}catch{}
  must(p&&U.test(p.request)&&raw.test(p.grossRaw)&&raw.test(p.walletRaw)&&raw.test(p.creditRaw),'先核对报价');
  if(!p.submitted&&beforeReserve){await beforeReserve(p);session();}
  last={...p,submitted:true};storage.setItem(key,JSON.stringify(last));
  const r=await api({op:'reserve',listing:item.id,request:p.request,units:p.units,credit_raw:p.creditRaw,expected_gross:p.grossRaw,expected_wallet:p.walletRaw});session();
  must(U.test(r?.orderId)&&['registration_pending','existing'].includes(r.status),'原订单待核验，请勿重复下单');
  last={...p,submitted:true,orderId:r.orderId};storage.setItem(key,JSON.stringify(last));return r;
 },
 resume(){try{return JSON.parse(storage.getItem(key)??'null')}catch{return null}},
 clearVerifiedTerminal(order){const p=this.resume();if(p?.orderId===order?.orderId&&['settled','expired','refunded','cancelled'].includes(order.state)){last=null;storage.removeItem(key)}}
 };
}
export function createMixedAdminWalletClient({provider,getSession,reviewerApi,storage=localStorage}){
 const initial=getSession(),actor=norm(initial?.address),reviewer='0x6d9b70a001ea401a804d815cdd0aa2eb90775152';
 const session=()=>{const s=getSession();must(initial?.role==='admin'&&s?.role==='admin'&&s.token===initial.token&&norm(s.address)===actor&&actor===reviewer,'请登录本单审核钱包')};
 return {async review(orderId,kind,confirmUser){
  session();must(U.test(orderId)&&['delivery','refund'].includes(kind),'审核操作无效');
  const key='siduo:mixed:admin:v4:'+actor+':'+orderId,previous=JSON.parse(storage.getItem(key)??'null'),receipt=kind==='delivery'?'delivery_reviewed':'refund_reviewed';
  if(previous){if(H.test(previous.hash??'')&&previous.kind===kind){await reviewerApi({op:'receipt',order:orderId,kind:receipt,tx_hash:previous.hash});return {status:'submitted_original'}}return {status:'reconcile_required'};}
  const x=await reviewerApi({op:kind==='delivery'?'prepare':'prepare_refund',order:orderId}),tx=x.plan;
  must(x?.status==='review_prepared'&&x.orderId===orderId&&x.executionAllowed===false&&x.secondReviewRequired===false&&A.test(x.vault)&&H.test(x.orderKey)&&H.test(x.snapshotHash)&&tx?.from===actor&&tx.to===REGISTRY&&tx.value==='0x0','原审核待核验');
  const data=tx.data;must(kind==='delivery'?/^0xef8168f3[0-9a-f]{256}$/.test(data)&&data.slice(10,74)===x.orderKey.slice(2)&&data.slice(-64)===x.reviewDigest?.slice(2):/^0xfd81d9fd[0-9a-f]{128}$/.test(data)&&data.slice(10,74)===x.orderKey.slice(2)&&data.slice(-64)===x.refundDigest?.slice(2),'原审核参数不符');
  const chain=await provider.request({method:'eth_chainId'}),accounts=await provider.request({method:'eth_accounts'});must(chain==='0x38'&&norm(accounts?.[0])===actor,'请切换到审核钱包及BNB链');
  const check=await provider.request({method:'eth_call',params:[{to:REGISTRY,data:'0xf8a8a076'+x.orderKey.slice(2)},'latest']});
  must('0x'+norm(check).slice(-40)===x.vault,'原单合约待核验');
  if(!await confirmUser({kind,walletRaw:x.walletRaw??x.refundRaw,creditRaw:x.creditRaw??x.restoredCreditRaw}))return {status:'cancelled_by_user'};
  session();must(await provider.request({method:'eth_chainId'})==='0x38'&&norm((await provider.request({method:'eth_accounts'}))?.[0])===actor,'钱包已切换');
  storage.setItem(key,JSON.stringify({kind,pending:true,at:Date.now()}));
  try{const hash=norm(await provider.request({method:'eth_sendTransaction',params:[{from:actor,to:REGISTRY,data,value:'0x0'}]}));must(H.test(hash),'审核状态不明');storage.setItem(key,JSON.stringify({kind,hash,at:Date.now()}));try{await reviewerApi({op:'receipt',order:orderId,kind:receipt,tx_hash:hash})}catch{}return {status:'submitted_original',txHash:hash};}
  catch(e){if(e?.code===4001){storage.removeItem(key);return {status:'cancelled_by_user'}}return {status:'reconcile_required'}}
 }};
}
const text=(doc,tag,v)=>{const e=doc.createElement(tag);e.textContent=v;return e};
const splitRows=(doc,p)=>{let e=doc.createElement('div');for(const [k,v] of [['商品原价',p.grossRaw],['消费额度抵扣',p.creditRaw],['实际钱包应付',p.walletRaw]])e.append(text(doc,'p',k+' '+formatAmount(v)+' SO'));return e};
export async function attachMixedCreditOption({host,assetSelector,qtyInput,item,getSession,api,provider,storage=localStorage,confirmUser=window.confirm,checkBalance=async()=>({enough:true}),statusOverride,beforeReserve}){
 const initial=getSession(),ctl=createMixedOfferController({getSession,item,api,storage,beforeReserve}),doc=host.ownerDocument;
 const alive=()=>!!initial?.token&&host.isConnected&&getSession()?.token===initial.token&&norm(getSession()?.address)===norm(initial.address)&&(!initial.expiresAt||initial.expiresAt>Date.now());
 let status;try{status=statusOverride??await ctl.status()}catch{return null}
 if(!alive())return null;
 if(status?.status!=='available'||status.intakeAvailable!==true||!raw.test(status.creditAvailableRaw??'')||BigInt(status.creditAvailableRaw)<=0n)return null;
 const block=doc.createElement('div'),check=doc.createElement('input'),amount=doc.createElement('input'),label=doc.createElement('label'),limitText=text(doc,'p',''),note=text(doc,'p',''),preview=doc.createElement('div');
 check.type='checkbox';amount.type='text';amount.inputMode='decimal';amount.value='';label.append(check,text(doc,'span','使用消费额度'));block.append(label,text(doc,'p','打开时积分余额 '+formatAmount(status.creditAvailableRaw)+' SO'),limitText,amount,note,preview,text(doc,'p','抵扣额度为实时核验结果，未锁定预算；最终以正式订单核验为准。'));host.append(block);
 let latest=null,seq=0,pendingTimer=null;
 const validSelection=()=>assetSelector.value==='SO'&&Number.isSafeInteger(Number(qtyInput.value))&&Number(qtyInput.value)>=1&&Number(qtyInput.value)<=100;
 const stopTimer=()=>{if(pendingTimer!==null){clearTimeout(pendingTimer);pendingTimer=null;}};
 function invalidate(message='核对本单最高抵扣…'){
  ++seq;latest=null;preview.replaceChildren();limitText.textContent=message;
  if(!check.checked)check.disabled=true;
 }
 function renderEstimate(){
  preview.replaceChildren();
  if(block.hidden||!check.checked||!latest)return;
  try{const creditRaw=amountRaw(amount.value);must(BigInt(creditRaw)>0n&&BigInt(creditRaw)<=BigInt(latest.maxCreditRaw),'超过当前订单最高可抵扣额度');
   preview.append(splitRows(doc,{grossRaw:latest.grossRaw,creditRaw,walletRaw:String(BigInt(latest.grossRaw)-BigInt(creditRaw))}));note.textContent='下单前再次核对实际应付金额。';
  }catch(e){note.textContent=String(e?.message??'请核对抵扣额度');}
 }
 async function refreshLimit(resetAmount){
  stopTimer();invalidate();
  const units=Number(qtyInput.value),ticket=seq;
  if(!alive()||!validSelection()){limitText.textContent='请选择 SO 和有效件数。';return null}
  try{
   const v=await api({op:'listing_credit',listing:item.id,units});
   if(ticket!==seq||!alive()||assetSelector.value!=='SO'||Number(qtyInput.value)!==units)return null;
   if(v?.eligible!==true){limitText.textContent='本商品或数量暂不可抵扣。';note.textContent=check.checked?'请取消勾选才能按全额付款。':'';check.disabled=!check.checked;return null}
   must(v.listingId===item.id&&v.units===units&&raw.test(v.grossRaw)&&raw.test(v.maxCreditRaw)&&raw.test(v.walletAtMaxRaw)&&BigInt(v.maxCreditRaw)>0n&&BigInt(v.walletAtMaxRaw)>0n&&BigInt(v.grossRaw)===BigInt(v.maxCreditRaw)+BigInt(v.walletAtMaxRaw),'最高抵扣额度待核验');
   must((v.ratioBps===null||Number.isInteger(v.ratioBps)&&v.ratioBps>=0&&v.ratioBps<=10000)&&BigInt(v.maxCreditRaw)<=100n*10n**18n&&BigInt(v.grossRaw)<=1000n*10n**18n&&(v.ratioBps===null||BigInt(v.maxCreditRaw)<=BigInt(v.grossRaw)*BigInt(v.ratioBps)/10000n),'抵扣比例待核验');
   latest=v;check.disabled=false;
   limitText.textContent=(v.ratioBps===null?'按当前额度与预算上限':'单笔最高抵扣比例 '+v.ratioBps/100+'%')+'；本单最多抵扣 '+formatAmount(v.maxCreditRaw)+' SO';
   if(resetAmount||!amount.value)amount.value=formatAmount(v.maxCreditRaw);renderEstimate();return v;
  }catch(e){if(ticket===seq&&alive()){limitText.textContent='本单抵扣额度暂未核验。';note.textContent=check.checked?'请稍后重试或取消勾选。':'';check.disabled=!check.checked;}return null}
 }
 // Only the final valid quantity is queried when a phone keyboard emits rapid input.
 // A checkout always cancels this display timer and performs its own fresh server check.
 const update=(defer)=>{stopTimer();block.hidden=assetSelector.value!=='SO';amount.hidden=!check.checked;
  invalidate(validSelection()?'核对本单最高抵扣…':'请选择 SO 和有效件数。');
  if(!alive()||!validSelection())return;
  if(defer)pendingTimer=setTimeout(()=>{pendingTimer=null;if(alive())void refreshLimit(true)},300);
  else void refreshLimit(true);
 };
 assetSelector.addEventListener('change',()=>update(false));qtyInput.addEventListener('input',()=>update(true));amount.addEventListener('input',renderEstimate);
 check.onchange=()=>{amount.hidden=!check.checked;note.textContent='';renderEstimate();if(check.checked&&!latest&&pendingTimer===null)void refreshLimit(true)};
 block.hidden=assetSelector.value!=='SO';amount.hidden=true;await refreshLimit(true);
 return {selected:()=>!block.hidden&&check.checked,async checkout(){
  if(!this.selected())return null;
  try{const old=ctl.resume();if(old?.submitted)return await ctl.reserve();
   const units=Number(qtyInput.value),creditRaw=amountRaw(amount.value),fresh=await refreshLimit(false);
   must(fresh&&this.selected()&&Number(qtyInput.value)===units&&BigInt(creditRaw)>0n&&BigInt(creditRaw)<=BigInt(fresh.maxCreditRaw),'抵扣额度或比例已变化，请重新核对');
   const q=await ctl.quote({units,creditRaw});must(q.grossRaw===fresh.grossRaw&&Number(qtyInput.value)===units&&this.selected(),'报价或数量已变化，请重新核对');preview.replaceChildren(splitRows(doc,q));const b=await checkBalance(q.walletRaw);if(!b?.enough){note.textContent='钱包余额不足，尚未创建订单。';return null}
   if(!await confirmUser('商品原价 '+formatAmount(q.grossRaw)+' SO，抵扣 '+formatAmount(q.creditRaw)+'，钱包实际支付 '+formatAmount(q.walletRaw)+' SO。确认下单？'))return null;
   must(Number(qtyInput.value)===units&&this.selected()&&amountRaw(amount.value)===creditRaw,'数量或抵扣额已变化，请重新核对');
   return ctl.reserve();
  }catch(e){note.textContent=String(e?.message??'原订单待核验');throw e}
 },controller:ctl};
}
const stateLabel={reserved:'正在核验付款合约',awaiting_payment:'待付款',paid:'等待商家交付',delivered:'待确认收货',received:'待管理员审核',reviewed:'钱包款待结算',credit_due:'钱包款已结算，平台补贴待核验',settled:'已结算',refund_requested:'退款待核验',refund_reviewed:'退款处理中',refunded:'已退款并恢复额度',expired:'已过期关闭（未付款 · 无需Gas）',cancelled:'已取消'};
export function formatBeijingTime(value){const d=new Date(value);return Number.isNaN(d.getTime())?'时间待核验':new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(d)+'（北京时间）'}
export function renderMixedOrderCard({doc,order,memberWallet,adminWallet,api,rechargeOrder=false,onRefresh=()=>{},confirmUser=window.confirm}){
 must(order.mode==='mixed_v4'&&U.test(order.orderId)&&Object.hasOwn(stateLabel,order.state),'订单待核验');
 const card=doc.createElement('section');card.className='card';
 card.append(text(doc,'h4','SO · '+order.orderId.slice(0,8)),text(doc,'p',formatBeijingTime(order.createdAt)),text(doc,'p',stateLabel[order.state]),splitRows(doc,order));
 if(order.role!=='buyer'){card.append(text(doc,'p','平台手续费 '+formatAmount(order.feeRaw)+' SO'),text(doc,'p','商家约定实收 '+formatAmount(order.sellerNetRaw)+' SO'));if(['credit_due','settled'].includes(order.state))card.append(text(doc,'p','平台补贴 '+(order.state==='settled'?'已付':'待付')+' '+formatAmount(order.creditNetRaw)+' SO'));}
 const info=text(doc,'p',''),button=(label,fn)=>{const b=text(doc,'button',label);b.type='button';b.onclick=async()=>{b.disabled=true;try{const r=await fn();if(r?.status==='submitted_original')info.textContent='原操作已提交，等待核验，请勿重复操作。';else if(r?.status==='reconcile_required')info.textContent='原操作状态待核验，请勿重复提交。';await onRefresh()}catch(e){info.textContent=String(e?.message??'原订单待核验')}finally{b.disabled=false}};card.append(b)};
 if(order.role==='buyer'&&order.state==='awaiting_payment'){
  if(Number(order.payUntil)<=Math.floor(Date.now()/1000))card.append(text(doc,'p','系统将核验未付款状态并免Gas关闭，请勿继续付款。'));
  else button('继续安全付款',()=>memberWallet.act(order.orderId,'pay',p=>confirmUser((p.status==='approve_exact'?'仅授权本单':'确认实际付款')+' '+formatAmount(p.walletRaw)+' SO？')));
 }
 if(order.role==='seller'&&order.state==='paid'&&rechargeOrder)card.append(text(doc,'p','话费充值请使用本单专用交付入口。'));
 else if(order.role==='seller'&&order.state==='paid'){const input=doc.createElement('input');if(order.fulfillment!=='digital'){input.placeholder='物流单号';card.append(input)}
  button('登记实际交付',async()=>{if(!confirmUser('确认实际交付？'))return null;return api({op:'delivery',order:order.orderId,tracking:order.fulfillment==='digital'?null:input.value.trim()})});}
 if(order.role==='buyer'&&order.state==='delivered')button('确认收到商品或服务',()=>memberWallet.act(order.orderId,'accept',()=>confirmUser('确认已经实际收到？')));
 if(order.role==='buyer'&&['paid','delivered'].includes(order.state))button('申请原单退款',()=>memberWallet.act(order.orderId,'refund',()=>confirmUser('仅退回原实际钱包付款，并恢复使用的额度，确认申请？')));
 if(order.role==='admin'&&order.state==='received')button('确认本次审核',()=>adminWallet.review(order.orderId,'delivery',()=>confirmUser('确认实际交付？原订单一次审核后自动结算。')));
 if(order.role==='admin'&&order.state==='refund_requested')button('核准原单退款',()=>adminWallet.review(order.orderId,'refund',()=>confirmUser('确认只退回原实际钱包付款并恢复额度？')));
 card.append(info);return card;
}
export function mountMixedDirectCheckout({host,created,api,provider,getSession,storage=localStorage,onOpenOrder,confirmUser=window.confirm,schedule=setTimeout}){
 const initial=getSession(),doc=host.ownerDocument,client=createMixedWalletClient({provider,getSession,memberApi:api,storage});
 must(U.test(created?.orderId)&&raw.test(created.grossRaw)&&raw.test(created.creditRaw)&&raw.test(created.walletRaw),'原订单待核验');
 const status=text(doc,'p','订单已创建，正在核验安全付款…'),controls=doc.createElement('div'),nav=text(doc,'button','查看我的订单');nav.type='button';
 host.replaceChildren(text(doc,'h4','订单 '+created.orderId.slice(0,8)),splitRows(doc,created),status,controls,nav);
 let closed=false,busy=false,reading=false,scheduled=false;
 const alive=()=>!closed&&host.isConnected&&getSession()?.token===initial?.token&&norm(getSession()?.address)===norm(initial?.address);
 nav.onclick=()=>{closed=true;void onOpenOrder?.()};const later=()=>{if(!scheduled&&alive()){scheduled=true;schedule(()=>{scheduled=false;if(alive())void refresh()},5000)}};
 const refresh=async()=>{
  if(!alive()||busy||reading){later();return}reading=true;
  try{
   const r=await api({op:'order',order:created.orderId}),o=r.order;
   if(!alive())return;
   must(o?.orderId===created.orderId&&o.role==='buyer'&&o.grossRaw===created.grossRaw&&o.creditRaw===created.creditRaw&&o.walletRaw===created.walletRaw,'原订单待核验');
   controls.replaceChildren();status.textContent=stateLabel[o.state]??'正在核验原订单';
   if(o.state==='awaiting_payment'){
    let q;try{q=await client.state(created.orderId,'pay')}catch{status.textContent='正在核验付款合约及钱包，请稍候。';later();return}
    if(q?.status==='insufficient_balance'){status.textContent='当前钱包余额不足，请勿重复下单。';later();return}
    const label=q?.status==='approve_exact'?'仅授权本单实际金额':q?.status==='pay_exact'?'在钱包确认付款':null;
    if(label){const b=text(doc,'button',label);b.type='button';b.onclick=async()=>{if(!alive()||busy)return;busy=true;b.disabled=true;try{const x=await client.act(created.orderId,'pay',p=>confirmUser((p.status==='approve_exact'?'仅授权':'确认付款')+' '+formatAmount(p.walletRaw)+' SO？'));status.textContent=x.status==='reconcile_required'?'原操作状态待核验，请勿重复操作。':x.status==='submitted_original'?'原操作已提交，等待系统核验。':'未付款，等待你的操作。';}catch(e){status.textContent=String(e?.message??'原订单待核验')}finally{busy=false;b.disabled=false;later()}};controls.append(b);}
    later();
   }else if(o.state==='reserved')later();
  }catch{if(alive()){status.textContent='原订单状态待核验，请勿重复下单或手动转账。';later()}}finally{reading=false}
 };
 void refresh();return()=>{closed=true;};
}
export function createMixedBrowserApi({getSession,role,publishableKey,fetcher=fetch}){
 const endpoint='https://iboscmmfdiqrmahbeeqg.supabase.co/functions/v1/'+(role==='admin'?'wallet-mall-v4-reviewer-closed':'wallet-mall-v4-reward-closed');
 return async body=>{
  const s=getSession();must(s&&s.role===role&&typeof s.token==='string'&&A.test(norm(s.address))&&(!s.expiresAt||s.expiresAt>Date.now()),'请重新登录');
  const r=await fetcher(endpoint,{method:'POST',headers:{'Content-Type':'application/json',apikey:publishableKey,'x-siduo-shop-session':s.token},body:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(body.op==='status'?4500:15000)});
  const j=await r.json();must(getSession()?.token===s.token&&norm(getSession()?.address)===norm(s.address),'钱包登录已变化');if(!r.ok)throw Error(j.error??'原订单待核验');return j;
 };
}

export async function mountSellerCreditConsent({host,item,getSession,publishableKey,fetcher=fetch,confirmUser=window.confirm}){
 const api=createMixedBrowserApi({getSession,role:'member',publishableKey,fetcher}),doc=host.ownerDocument;
 let view;try{view=await api({op:'seller_credit_view',listing:item.id});}catch{return null;}
 if(!host.isConnected||view.listingId!==item.id||view.executionAllowed!==false||typeof view.enabled!=='boolean')return null;
 const panel=doc.createElement('section'),notice=text(doc,'p',''),input=doc.createElement('input'),label=doc.createElement('label'),save=text(doc,'button','保存消费额度抵扣设置');
 input.type='checkbox';input.checked=view.enabled;label.append(input,text(doc,'span','允许该商品使用消费奖励额度抵扣（SO 支付）'));
 panel.append(label,text(doc,'p','平台补贴与买家付款合计为商品成交额。仅影响新订单，已创建订单保留原约定。'),save,notice);host.append(panel);save.type='button';
 save.onclick=async()=>{if(save.disabled)return;save.disabled=true;try{
  if(!await confirmUser('确认'+(input.checked?'允许':'停止')+'此商品的新消费额度抵扣？'))return;
  const v=await api({op:'seller_credit_set',listing:item.id,enabled:input.checked,revision:String(view.revision)});
  must(['saved','existing'].includes(v.status)&&v.enabled===input.checked&&/^[0-9]+$/.test(v.revision),'设置待核验');
  view={...view,...v};notice.textContent='设置已保存。';
 }catch{notice.textContent='设置未确认，请刷新后再操作。'}finally{save.disabled=false}};
 return panel;
}
