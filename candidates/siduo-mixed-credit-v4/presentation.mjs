// Closed view model for member/seller/admin. No network, signing, wallet calls, or DOM HTML injection.
const must=(x,m)=>{if(!x)throw Error(m)};
export function formatSO(raw){
 must(typeof raw==='string'&&/^(0|[1-9]\d{0,77})$/.test(raw),'amount');
 const padded=raw.padStart(19,'0'),whole=padded.slice(0,-18),frac=padded.slice(-18).replace(/0+$/,'');
 return whole+(frac?'.'+frac:'')+' SO';
}
const label={reserved:'等待订单核验',awaiting_payment:'待付款',paid:'已付款，待商家交付',delivered:'等待确认收货',received:'等待管理员审核',reviewed:'等待钱包付款结算',credit_due:'钱包付款已结算，待平台补贴',settled:'已结算',cancelled:'已取消',expired:'已过期关闭（未付款）',refund_requested:'退款待审核',refund_reviewed:'退款处理中',refunded:'已退回实际付款并恢复额度'};
export function memberQuoteView(q){
 must(q?.asset==='SO'&&q.grossRaw&&q.creditRaw&&q.walletRaw&&BigInt(q.grossRaw)===BigInt(q.creditRaw)+BigInt(q.walletRaw),'invalid quote');
 return {rows:[['商品原价',formatSO(q.grossRaw)],['消费额度抵扣',formatSO(q.creditRaw)],['实际钱包应付',formatSO(q.walletRaw)]],
  hint:'消费额度不可提现、转让或兑换。网络 Gas 由钱包单独显示。',actionLabel:'下单并付款',enabled:false};
}
export function orderView(o,role,actor){
 must(o?.asset==='SO'&&Object.hasOwn(label,o.state)&&['buyer','seller','admin'].includes(role),'order view');
 must(role==='admin'||actor===(role==='buyer'?o.buyer:o.seller),'order ownership');
 const t=o.terms;must(BigInt(t.grossRaw)===BigInt(t.walletRaw)+BigInt(t.creditRaw)&&BigInt(t.sellerNetRaw)===BigInt(t.walletNetRaw)+BigInt(t.creditNetRaw),'amounts');
 const rows=[['商品原价',formatSO(t.grossRaw)],['消费额度抵扣',formatSO(t.creditRaw)],['买家实际付款',formatSO(t.walletRaw)]];
 if(role!=='buyer'){
  rows.push(['平台手续费',formatSO(t.feeRaw)],['商家约定实收',formatSO(t.sellerNetRaw)]);
  if(['credit_due','settled'].includes(o.state)){rows.push(['钱包交易实收',formatSO(t.walletNetRaw)],['平台补贴'+(o.state==='settled'?'已付':'待付'),formatSO(t.creditNetRaw)]);}
  else rows.push(['预计钱包结算',formatSO(t.walletNetRaw)],['预计平台补贴',formatSO(t.creditNetRaw)]);
 }
 if(o.state==='refunded')rows.push(['退回原付款',formatSO(t.walletRaw)],['恢复消费额度',formatSO(t.creditRaw)]);
 return {stateLabel:label[o.state],rows,action:role==='admin'&&o.state==='received'?{label:'审核本单（钱包款及平台补贴）',enabled:false}:null,
  hint:o.state==='credit_due'&&role!=='buyer'?'原审核已通过，等待专用奖励钱包限额自动付款；无需再次审核。未核验前不会标记为全部结算。':null};
}
export function renderView(host,view){
 host.replaceChildren();
 const doc=host.ownerDocument;if(view.stateLabel){const p=doc.createElement('p');p.className='state';p.textContent=view.stateLabel;host.append(p);}
 for(const [key,val] of view.rows){const row=doc.createElement('div');row.className='order-line';const name=doc.createElement('span'),value=doc.createElement('strong');name.textContent=key;value.textContent=val;row.append(name,value);host.append(row);}
 if(view.hint){const p=doc.createElement('p');p.className='muted';p.textContent=view.hint;host.append(p);}
 if(view.action||view.actionLabel){const b=doc.createElement('button');b.type='button';b.disabled=true;b.textContent=view.action?.label??view.actionLabel;host.append(b);}
}
