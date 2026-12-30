const assets=['SO','USDT','USDC'], uint=/^(0|[1-9][0-9]{0,77})$/, uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const qaListings=new Set(["51425928-1bc0-4e91-b285-ceb18ebde3be","b21060e1-cea4-40cc-b7ad-c375eee5997d"]);
const qaOrders=new Set(["ebc7db4e-104e-faca-65b5-17a0002d8f17"]);
const wallet=/^0x[a-f0-9]{40}$/;
const stages={paid:'fulfill',delivered:'pending',received:'pending',reviewed:'pending',credit_due:'pending',settled:'settled',refund_requested:'aftercare',refund_reviewed:'aftercare',refunded:'aftercare',expired:'closed',expired_unpaid:'closed',cancelled:'closed',reserved:'unpaid',quoted:'unpaid',registration_pending:'unpaid',awaiting_payment:'unpaid'};
const stageNames={all:'全部',fulfill:'待交付',pending:'待收货／结算',settled:'已结算',aftercare:'退款／售后',unpaid:'待付款',closed:'已关闭',unknown:'待核验'};
export function merchantOrders(list,address){
 if(!Array.isArray(list)||!wallet.test(address??''))return [];
 const seen=new Set();return list.filter(o=>{
  if(!o||!uuid.test(o.id??'')||seen.has(o.id)||qaListings.has(o.listingId)||qaOrders.has(o.id))return false;
  const match=o.mode==='mixed_v4'?o.role==='seller'&&o.orderId===o.id:o.seller===address;
  if(match)seen.add(o.id);return match;
 });
}
export const merchantStage=o=>stages[o?.state]??'unknown';
export function merchantSummary(rows){
 const counts=Object.fromEntries(Object.keys(stageNames).map(k=>[k,0]));
 const totals=Object.fromEntries(assets.map(a=>[a,{gross:0n,fee:0n,net:0n,n:0}]));
 let incomplete=false;
 for(const o of rows){counts.all++;counts[merchantStage(o)]++;
  if(o.state!=='settled')continue;
  const a=o.mode==='mixed_v4'?'SO':o.asset;
  if(!assets.includes(a)||!uint.test(o.grossRaw??'')||!uint.test(o.feeRaw??'')){incomplete=true;continue}
  const gross=BigInt(o.grossRaw),fee=BigInt(o.feeRaw),net=o.mode==='mixed_v4'&&uint.test(o.sellerNetRaw??'')?BigInt(o.sellerNetRaw):gross-fee;
  if(gross<=0n||fee>=gross||net<0n||net+fee!==gross||(o.mode==='mixed_v4'&&!uint.test(o.sellerNetRaw??''))){incomplete=true;continue}
  const v=totals[a];v.n++;v.gross+=gross;v.fee+=fee;v.net+=net;
 }
 return {counts,totals,incomplete};
}
export function formatMerchantAmount(n){const u=10n**18n,f=(n%u).toString().padStart(18,'0').replace(/0+$/,'');return (n/u).toString()+(f?'.'+f:'')}
export function merchantProductSummary(rows){
 const p={approved:0,pending:0,rejected:0,withdrawn:0,low:0,unknown:0,all:0};
 if(!Array.isArray(rows))return null;
 for(const r of rows){if(!r||!uuid.test(r.id??''))continue;p.all++;if(['approved','pending','rejected','withdrawn'].includes(r.status))p[r.status]++;else p.unknown++;
  if(r.status==='approved'&&Number.isInteger(r.seller_stock)&&r.seller_stock>=0&&r.seller_stock<=3)p.low++;
 }
 return p;
}
export function merchantMatches(o,filter,query){
 const q=String(query??'').trim().toLowerCase();
 return (filter==='all'||merchantStage(o)===filter)&&(!q||String(o.id??'').toLowerCase().includes(q)||String(o.mode==='mixed_v4'?'SO':o.asset??'').toLowerCase().includes(q));
}
function el(doc,t,x){const e=doc.createElement(t);if(x!==undefined)e.textContent=x;return e}
export function mountMerchantSummary({host,rows,complete,overview,filterCards}){
 const doc=host.ownerDocument,s=merchantSummary(rows),box=el(doc,'section');box.className='merchant-orders-summary';
 box.append(el(doc,'h3','销售经营概览'),el(doc,'p','基于本次接口返回的本人销售订单统计（排除已知验收专用订单），不代表平台总成交或钱包可用余额。'));
 if(!complete)box.append(el(doc,'p','部分订单来源暂未读取，统计暂不显示，避免把未同步误作零。'));
 else{
  const cards=el(doc,'div');cards.className='merchant-metrics';
  for(const [key,title] of [['all','销售订单'],['fulfill','待交付'],['pending','待收货／结算'],['settled','已结算'],['aftercare','退款／售后']]){
   const card=el(doc,'div');card.className='merchant-metric';card.append(el(doc,'span',title),el(doc,'strong',String(s.counts[key])));cards.append(card)
  }
  box.append(cards,el(doc,'h4','已结算销售收入（按原订单币种）'));
  if(s.incomplete)box.append(el(doc,'p','有订单金额待核验，暂不汇总收入。'));
  else{
   const income=el(doc,'div');income.className='merchant-metrics';
   for(const a of assets){const v=s.totals[a],c=el(doc,'div');c.className='merchant-metric';c.append(el(doc,'span',a),el(doc,'strong',formatMerchantAmount(v.net)),el(doc,'small','成交额 '+formatMerchantAmount(v.gross)+' · 平台费 '+formatMerchantAmount(v.fee)));income.append(c)}
   box.append(income);
  }
 }
 if(!overview){
  const form=el(doc,'div');form.className='merchant-filters';const label=el(doc,'label','订单状态'),sel=el(doc,'select'),search=el(doc,'input'),sl=el(doc,'label','订单号／币种');
  sel.setAttribute('aria-label','订单状态');for(const [k,v] of Object.entries(stageNames)){const o=el(doc,'option',v);o.value=k;sel.append(o)}
  search.type='search';search.placeholder='搜索订单号或 SO / USDT / USDC';search.setAttribute('aria-label','搜索销售订单');
  const status=el(doc,'p','');status.setAttribute('role','status');
  function apply(){const count=filterCards(sel.value,search.value);status.textContent='当前显示 '+count+' 笔销售订单'}
  label.append(sel);sl.append(search);form.append(label,sl,status);box.append(form);sel.addEventListener('change',apply);search.addEventListener('input',apply);
 }
 host.append(box);
}
