const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,V4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,ASSETS=['SO','USDT','USDC'];
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const validText=(s,max)=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=max&&!/\p{Cc}/u.test(s);
const exact=(x,ks)=>plain(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const raw=x=>typeof x==='string'&&/^[1-9][0-9]{0,24}$/.test(x)&&BigInt(x)<=10n**21n;
const validExpiry=(s,now)=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&Date.parse(s)>now;
const fmt=s=>{const v=BigInt(s),frac=(v%10n**18n).toString().padStart(18,'0').replace(/0+$/,'');return (v/10n**18n).toString()+(frac?'.'+frac:'')};
const details=['listingId','asset','grossRaw','denomination','serviceRegion','operator','intakeUntil'];
export function safePilotOffer(x,now=Date.now()){
 if(x===null)return null;if(!plain(x)||!['buyer','seller'].includes(x.role))return null;
 if(x.status==='closed'&&exact(x,['role','status']))return {role:x.role,status:x.status};
 if(x.status==='consumed'&&exact(x,['role','status','orderId'])&&UUID.test(x.orderId??''))return {role:x.role,status:x.status,orderId:x.orderId};
 const shape=x.role==='buyer'&&x.status==='available'?['role','status',...details,'title','feeBps','requestId','orderId']:x.role==='seller'&&x.status==='setup'?['role','status',...details,'groupId']:x.role==='seller'&&x.status==='submitted'?['role','status',...details,'groupId','listingState']:null;
 if(!shape||!exact(x,shape)||!V4.test(x.listingId??'')||!ASSETS.includes(x.asset)||!raw(x.grossRaw)||!validText(x.denomination,30)||!validText(x.serviceRegion,40)||!validText(x.operator,40)||!validExpiry(x.intakeUntil,now))return null;
 if(x.role==='buyer'&&(!validText(x.title,100)||!Number.isInteger(x.feeBps)||x.feeBps!==(x.asset==='SO'?0:500)||!V4.test(x.requestId??'')||!UUID.test(x.orderId??'')))return null;
 if(x.role==='seller'&&(!V4.test(x.groupId??'')||x.status==='submitted'&&!['pending','approved','rejected','withdrawn'].includes(x.listingState)))return null;
 return {...x};
}
export function buildPilotItem(data,now=Date.now()){
 const x=safePilotOffer(data,now);if(x?.role!=='buyer'||x.status!=='available')throw Error('PILOT_UNAVAILABLE');
 const p={SO:null,USDT:null,USDC:null};p[x.asset]=x.grossRaw;
 return {id:x.listingId,title:x.title,skuKind:'recharge',seller_fulfillment:'digital',price_so:p.SO,price_usdt:p.USDT,price_usdc:p.USDC,currency_policy:{allowed:[x.asset]},phonePilot:{request:x.requestId,orderId:x.orderId,asset:x.asset,grossRaw:x.grossRaw,feeBps:x.feeBps,intakeUntil:x.intakeUntil}};
}
export function validatePilotPin(p,asset,units,now=Date.now()){
 return plain(p)&&V4.test(p.request??'')&&UUID.test(p.orderId??'')&&ASSETS.includes(p.asset)&&p.asset===asset&&units===1&&raw(p.grossRaw)&&p.feeBps===(p.asset==='SO'?0:500)&&validExpiry(p.intakeUntil,now);
}
export function validPilotQuote(p,q,asset,units,now=Date.now()){
 return validatePilotPin(p,asset,units,now)&&q?.asset===asset&&q.units===1&&q.gross_raw===p.grossRaw&&q.unit_raw===p.grossRaw&&String(q.fee_bps)===String(p.feeBps);
}
export function buildPilotSellerRequest(data,title,description,now=Date.now()){
 const x=safePilotOffer(data,now);if(x?.role!=='seller'||!['setup','submitted'].includes(x.status)||!validText(title,60)||typeof description!=='string'||description.trim()!==description||description.length<1||description.length>1200||/[^\P{Cc}\n]/u.test(description))throw Error('PILOT_UNAVAILABLE');
 const prices={SO:null,USDT:null,USDC:null};prices[x.asset]=x.grossRaw;
 return {op:'pilot_create',request:x.groupId,payload:{title,description,kind:'recharge',fulfillment:'digital',targetKind:'phone',serviceRegion:x.serviceRegion,operator:x.operator,variants:[{label:x.denomination,prices,stock:1}]}};
}
const el=(d,tag,t)=>{const e=d.createElement(tag);if(t!==undefined)e.textContent=t;return e};
export async function mountPhonePilot({host,api,skuApi,mountOffer,alive=()=>host.isConnected,onOrder=()=>{},onCreated=()=>{},now=Date.now}){
 const d=host.ownerDocument;
 host.replaceChildren();const section=el(d,'section');section.className='card';const heading=el(d,'h2','单笔话费验收'),msg=el(d,'p','正在核对指定会员…');section.append(heading,msg);host.append(section);
 let x;try{x=safePilotOffer(await api({op:'pilot_offer'}),now());}catch{}
 if(!alive())return false;
 if(!x){host.replaceChildren();return false;}
 if(x.status==='closed'){msg.textContent='单笔验收尚未开放或已到期。';return false;}
 if(x.status==='consumed'){msg.textContent='该专项已创建原订单，请到订单中继续处理，不要重复下单。';const b=el(d,'button','查看原订单');b.onclick=()=>onOrder(x.orderId);section.append(b);return true;}
 if(x.status==='submitted'){msg.textContent='话费商品已提交原有审核流程。请等待审核，勿重复创建。';return true;}
 msg.textContent='仅限指定会员、单份充值。'+x.serviceRegion+' · '+x.operator+' · 面额 '+x.denomination+' · 售价 '+fmt(x.grossRaw)+' '+x.asset;
 if(x.role==='buyer'){
  section.append(el(d,'p','付款核验后商家用自己的渠道办理，收到成功凭证及实际到账后再确认。'));
  const target=el(d,'div');section.append(target);await mountOffer({host:target,item:buildPilotItem(x,now()),onCreated:onOrder});return true;
 }
 const title=el(d,'input'),desc=el(d,'textarea'),submit=el(d,'button','提交单笔话费商品审核');title.value='手机话费充值';title.maxLength=60;desc.value='通过商家自己的正规充值渠道办理，按原订单实际成功凭证交付。';desc.maxLength=1200;
 const titleLabel=el(d,'label','商品名称'),descLabel=el(d,'label','商品说明');titleLabel.append(title);descLabel.append(desc);
 section.append(titleLabel,descLabel,el(d,'p','面额、币种、售价和库存已锁定。提交后仍需原管理员审核，不会公开上架。'),submit);
 let busy=false,done=false,pinned=null;submit.type='button';submit.onclick=async()=>{
   if(busy||done||!alive())return;
   let request;try{request=buildPilotSellerRequest(x,title.value.trim(),desc.value.trim(),now());if(pinned&&JSON.stringify(request)!==JSON.stringify(pinned))throw Error('PILOT_CONFLICT');pinned=request}catch{msg.textContent='请核对原单和商品资料，不要更换提交内容。';return}
   busy=true;submit.disabled=title.disabled=desc.disabled=true;
   try{const g=await skuApi(request);if(!alive())return;if(g?.groupId!==x.groupId||g?.variants?.length!==1||g.variants[0].listingId!==x.listingId)throw Error('PILOT_CONFLICT');done=true;msg.textContent='已提交指定话费商品，等待原管理员审核。';await onCreated(g)}catch{if(alive())msg.textContent='提交结果待核验。可重试原固定资料，勿新建商品。'}finally{busy=false;if(alive()&&!done)submit.disabled=false}
 };return true;
}
