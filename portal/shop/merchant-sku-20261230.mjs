// Local candidate only. Each child remains an original listing: no custom checkout, no price arithmetic except original denomination parsing for merchant draft.
const endpoint='https://iboscmmfdiqrmahbeeqg.supabase.co/functions/v1/wallet-merchant-sku',assets=['SO','USDT','USDC'];
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const excluded=new Set(['51425928-1bc0-4e91-b285-ceb18ebde3be','b21060e1-cea4-40cc-b7ad-c375eee5997d']);
const txt=(s,min,max)=>typeof s==='string'&&s===s.trim()&&[...s].length>=min&&[...s].length<=max&&!/\p{Cc}/u.test(s);
const el=(d,t,v)=>{const e=d.createElement(t);if(v!==undefined)e.textContent=v;return e};
export function parseSkuPrice(s){
 if(typeof s!=='string'||! /^(0|[1-9][0-9]{0,6})(\.[0-9]{1,18})?$/.test(s))throw Error('INVALID_PRICE');
 const [whole,frac='']=s.split('.'),v=BigInt(whole)*10n**18n+BigInt(frac.padEnd(18,'0'));
 if(v<=0n||v>10n**24n)throw Error('INVALID_PRICE');return v.toString()
}
export function makeSkuApi({getSession,checkWallet,publishableKey,fetcher=fetch}){
 return async body=>{
  const s=getSession();if(s?.role!=='member'||s.expiresAt<=Date.now()||!s.token)throw Error('SESSION_REQUIRED');
  await checkWallet();if(getSession()!==s)throw Error('SESSION_REQUIRED');
  const r=await fetcher(endpoint,{method:'POST',headers:{apikey:publishableKey,'content-type':'application/json','x-siduo-shop-session':s.token},body:JSON.stringify(body),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(30000)});
  const j=await r.json();await checkWallet();if(getSession()!==s)throw Error('SESSION_REQUIRED');if(!r.ok)throw Error(j.error??'UNAVAILABLE');return j.data;
 };
}
function validMeta(m){
 return m&&uuid.test(m.groupId??'')&&uuid.test(m.listingId??'')&&!excluded.has(m.listingId)&&txt(m.title,1,60)&&txt(m.label,1,30)&&m.groupRevision===1&&Number.isSafeInteger(m.listingRevision)&&m.listingRevision>=1&&Number.isInteger(m.position)&&m.position>=1&&m.position<=8&&['standard','recharge'].includes(m.kind)&&txt(m.serviceRegion,0,40)&&txt(m.operator,0,40)&&
 (m.kind==='standard'?m.targetKind===null&&!m.serviceRegion&&!m.operator:['phone','account'].includes(m.targetKind));
}
// Never trust metadata for price, availability, checkout identity, owner, or acceptance.
// Only decorate the original server-issued listing objects in this exact catalog response.
export function groupCatalogRows(rows,meta){
 if(!Array.isArray(rows))return [];
 const safe=rows.filter(x=>x&&uuid.test(x.id??'')&&!excluded.has(x.id));
 const byId=new Map();
 if(Array.isArray(meta)&&meta.length<=50)for(const m of meta){
  if(!validMeta(m))continue;
  if(byId.has(m.listingId)){byId.set(m.listingId,null);continue}
  byId.set(m.listingId,m)
 }
 const grouped=new Map(),out=[];
 for(const item of safe){
  const m=byId.get(item.id);
  if(!m||item.title!==m.title+' · '+m.label||Number.isSafeInteger(item.revision)&&item.revision!==m.listingRevision||m.kind==='recharge'&&item.seller_fulfillment!=='digital'){out.push({id:'listing:'+item.id,item});continue}
  let group=grouped.get(m.groupId);
  if(!group){group={id:'group:'+m.groupId,groupId:m.groupId,title:m.title,kind:m.kind,targetKind:m.targetKind,serviceRegion:m.serviceRegion,operator:m.operator,variants:[]};grouped.set(m.groupId,group);out.push(group)}
  if(group.title!==m.title||group.kind!==m.kind||group.targetKind!==m.targetKind||group.serviceRegion!==m.serviceRegion||group.operator!==m.operator||group.variants.some(x=>x.position===m.position||x.label===m.label)||group.variants.length>=8){out.push({id:'listing:'+item.id,item});continue}
  group.variants.push({label:m.label,position:m.position,item}); // original object identity unchanged
 }
 for(const group of grouped.values())group.variants.sort((a,b)=>a.position-b.position);
 return out;
}
// Every child card has the existing explicit quote/payment control. Never remove or remount a selected child
// on a variant change. Native details can expand the available variants without creating an order or payment.
export function renderSkuGroupCard({document:d,row,buildCard,priceText=()=>''}){
 if(!row?.variants?.length||typeof buildCard!=='function')throw Error('INVALID_GROUP');
 const card=el(d,'article');card.className='card sku-group';
 const details=el(d,'details'),summary=el(d,'summary'),title=el(d,'strong',row.title);
 title.className='sku-group-title';summary.append(title,el(d,'span',' · '+row.variants.length+' 个已审核规格'));
 details.append(summary,el(d,'p',row.kind==='recharge'?'请选择实际充值面额；金额、库存和充值资料均按所选规格核对。':'请选择实际商品规格；每个规格独立售价与库存。'));
 if(row.kind==='recharge'&&(row.serviceRegion||row.operator))details.append(el(d,'p',[row.serviceRegion,row.operator].filter(Boolean).join(' · ')));
 for(const {item,label} of row.variants){const slot=el(d,'section');slot.className='sku-variant-slot';slot.append(el(d,'p',label+(priceText(item)?' · '+priceText(item):'')),buildCard({...item,skuKind:row.kind},{groupId:row.groupId,kind:row.kind,targetKind:row.targetKind,serviceRegion:row.serviceRegion,operator:row.operator,label}));details.append(slot)}
 card.append(details);return card;
}
const messages={SKU_MODE_CLOSED:'该商品类型暂未开放，请稍后再试。',INVALID_SKU_GROUP:'请核对规格名称、售价、库存和服务资料。',SKU_REQUEST_CONFLICT:'该提交编号已用于其他商品，请刷新后核对。',LISTING_SO_LOW:'钱包 SO 余额低于商品上架门槛。',LISTING_GATE_CHANGED:'上架门槛刚更新，请刷新后再提交。',LISTING_CHAIN_UNAVAILABLE:'暂时无法核对钱包余额，请稍后再试。',LISTING_CURRENCY_NOT_ALLOWED:'该币种暂不可用于商品上架。',SESSION_REQUIRED:'会员登录已失效，请重新登录。',INVALID_PRICE:'请填写有效的正数售价（最多18位小数，单价最多100万）。'};
export async function mountSkuEditor({host,api,alive,allowedAssets=assets,onCreated=()=>{},uuidFactory=()=>crypto.randomUUID()}){
 const d=host.ownerDocument,section=el(d,'section'),status=el(d,'p','正在读取多规格商品…');status.setAttribute('role','status');section.className='card sku-editor';section.append(el(d,'h3','多规格／固定面额商品'),status);host.replaceChildren(section);
 let state;try{state=await api({op:'mine'});if(!alive())return;if(!state||typeof state.standardEnabled!=='boolean'||typeof state.rechargeEnabled!=='boolean'||!Array.isArray(state.groups))throw Error('UNAVAILABLE')}catch(e){if(alive())status.textContent=messages[e.message]??'多规格商品暂未读取；普通商品管理照常。';return}
 status.textContent='';
 for(const g of state.groups){if(typeof g.title==='string'&&Array.isArray(g.variants))section.append(el(d,'p',g.title+'：'+g.variants.map(x=>x.label+' ('+({pending:'待审核',approved:'已审核',rejected:'未通过',withdrawn:'已撤回'}[x.status]??'未知')+')').join('、')))}
 if(!state.standardEnabled&&!state.rechargeEnabled){section.append(el(d,'p','多规格及充值商品暂未开放；单规格商品继续使用原有上架功能。'));return}
 const form=el(d,'form');form.className='listing-form';
 const field=(label,tag,max)=>{const wrap=el(d,'label',label),input=el(d,tag);if(max)input.maxLength=max;wrap.append(input);form.append(wrap);return input};
 const title=field('商品统一名称','input',60),description=field('商品介绍','textarea',1200);title.required=description.required=true;
 const kind=field('商品类别','select');
 for(const [value,label,enabled] of [['standard','常规多规格商品',state.standardEnabled],['recharge','充值服务／固定面额',state.rechargeEnabled]])if(enabled){const o=el(d,'option',label);o.value=value;kind.append(o)}
 kind.value=state.standardEnabled?'standard':'recharge';
 const fulfillment=field('商品交付方式','select');for(const [v,t] of [['physical','实物（物流配送）'],['digital','线上服务']]){const o=el(d,'option',t);o.value=v;fulfillment.append(o)}fulfillment.value='digital';
 const serviceBox=el(d,'div'),targetLabel=el(d,'label','充值对象类型'),target=el(d,'select');for(const [v,t] of [['phone','手机号码'],['account','服务账号']]){const o=el(d,'option',t);o.value=v;target.append(o)}target.value='phone';targetLabel.append(target);
 const regionLabel=el(d,'label','适用地区（可选）'),region=el(d,'input'),operatorLabel=el(d,'label','运营商／服务商（可选）'),operator=el(d,'input');region.maxLength=operator.maxLength=40;regionLabel.append(region);operatorLabel.append(operator);serviceBox.append(targetLabel,regionLabel,operatorLabel);form.append(serviceBox);
 const setKind=()=>{const r=kind.value==='recharge';serviceBox.hidden=!r;if(r)fulfillment.value='digital';fulfillment.disabled=r};kind.onchange=setKind;setKind();
 const variantsHost=el(d,'div'),rows=[];form.append(el(d,'p','至少2个、最多8个规格。价格和库存各自独立；每个规格提交原有管理员审核，照片可随后逐个编辑。'),variantsHost);
 const allowed=assets.filter(a=>allowedAssets.includes(a)),add=el(d,'button','新增规格'),submit=el(d,'button','创建规格并提交审核');add.type='button';submit.type='submit';
 const updateButtons=()=>{add.disabled=rows.length>=8;for(const r of rows)r.remove.disabled=rows.length<=2};
 const addRow=()=>{if(rows.length>=8)return;const row=el(d,'fieldset');row.className='sku-variant-draft';row.append(el(d,'legend','规格／面额'));
  const label=el(d,'input'),ll=el(d,'label','规格名称（例：红色 / 30元）');label.maxLength=30;label.required=true;ll.append(label);row.append(ll);
  const prices={};for(const a of assets){const l=el(d,'label',a+' 单件售价（不接受此币种可留空）'),p=el(d,'input');p.inputMode='decimal';p.maxLength=27;p.disabled=!allowed.includes(a);l.append(p);row.append(l);prices[a]=p}
  const stock=el(d,'input'),sl=el(d,'label','可售库存（件／份）');stock.type='number';stock.min='0';stock.max='100000';stock.step='1';stock.value='0';stock.required=true;sl.append(stock);row.append(sl);
  const remove=el(d,'button','移除此规格');remove.type='button';const holder={row,label,prices,stock,remove};remove.onclick=()=>{if(rows.length<=2)return;rows.splice(rows.indexOf(holder),1);row.remove();updateButtons()};row.append(remove);variantsHost.append(row);rows.push(holder);updateButtons();
 };add.onclick=addRow;addRow();addRow();form.append(add,submit);section.append(form);
 let busy=false,done=false,last=null,request=null;
 form.onsubmit=async e=>{e.preventDefault();if(busy||done||!alive())return;
  let payload;
  try{
   const rawTitle=title.value.trim(),rawDesc=description.value.trim().replace(/\r\n?/g,'\n'),labels=rows.map(r=>r.label.value.trim());
   if(!txt(rawTitle,1,60)||[...rawDesc].length<1||[...rawDesc].length>1200||/[^\P{Cc}\n]/u.test(rawDesc)||labels.some(l=>!txt(l,1,30))||new Set(labels.map(l=>l.toLowerCase())).size!==rows.length||rows.length<2||rows.length>8)throw Error('INVALID_SKU_GROUP');
   const variants=rows.map((r,i)=>{if(!/^(0|[1-9][0-9]{0,5})$/.test(r.stock.value)||Number(r.stock.value)>100000)throw Error('INVALID_SKU_GROUP');const prices=Object.fromEntries(assets.map(a=>[a,allowed.includes(a)&&r.prices[a].value.trim()?parseSkuPrice(r.prices[a].value.trim()):null]));if(!assets.some(a=>prices[a]!==null))throw Error('INVALID_PRICE');return {label:labels[i],stock:Number(r.stock.value),prices}});
   const recharge=kind.value==='recharge',serviceRegion=recharge?region.value.trim():'',provider=recharge?operator.value.trim():'';
   if(!['standard','recharge'].includes(kind.value)||!['physical','digital'].includes(fulfillment.value)||!txt(serviceRegion,0,40)||!txt(provider,0,40)||recharge&&!['phone','account'].includes(target.value))throw Error('INVALID_SKU_GROUP');
   payload={title:rawTitle,description:rawDesc,kind:kind.value,fulfillment:recharge?'digital':fulfillment.value,targetKind:recharge?target.value:null,serviceRegion,operator:provider,variants};
  }catch(err){status.textContent=messages[err.message]??'请核对填写内容。';return}
  const serialized=JSON.stringify(payload);if(serialized!==last){request=uuidFactory();last=serialized}
  busy=true;submit.disabled=true;status.textContent='正在核对上架资格并创建各规格…';
  try{const g=await api({op:'create',request,payload});if(!alive())return;if(g?.groupId!==request||!Array.isArray(g.variants)||g.variants.length!==rows.length)throw Error('UNAVAILABLE');done=true;status.textContent='已提交 '+g.variants.length+' 个独立规格等待审核。请在下方商品与库存分别编辑照片、价格及库存。';await onCreated(g)}
  catch(err){if(alive())status.textContent=messages[err.message]??'提交结果未确认，请使用相同内容重试（不会重复创建）。'}
  finally{busy=false;if(alive()&&!done)submit.disabled=false}
 };
}
