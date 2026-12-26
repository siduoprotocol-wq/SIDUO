(()=>{
"use strict";
const n=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e},H=/^0x[0-9a-f]{64}$/i,U=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const dec=v=>window.SiduoGeneralWallet.decimal(v);
const note=e=>String(e?.message||"操作暂未确认，请核对原订单，不要重复付款。").slice(0,180);
function button(host,label,run,out){const b=n("button",label);b.type="button";host.append(b);b.onclick=async()=>{b.disabled=true;try{await run()}catch(e){out.textContent=note(e)}finally{b.disabled=false}};return b;}
function paymentPanel(host,{call,flow,member,alive,quote,order}){
 const card=n("article"),msg=n("p"),detail=n("p"),step=n("p");msg.setAttribute("role","status");step.setAttribute("aria-live","polite");card.className="so-general-payment";host.append(card);const oid=quote?.order_id||order.order_id;
 card.append(n("h4","充值订单 "+oid.slice(0,8)),msg,detail,step);
 const state=()=>alive()&&card.isConnected;
 if(order?.state==="sent"){msg.textContent="SO 已发放，请查看钱包余额。";return;}
 if(order?.state==="review"){msg.textContent="已核验到账，等待管理员审核及自动结算。";return;}
 const primary=n("button","正在核对订单…");primary.type="button";primary.disabled=true;primary.className="so-recharge-action";primary.style.width="100%";card.append(primary);
 const advanced=n("details"),summary=n("summary","订单异常处理（通常不需要）");advanced.append(summary);
 advanced.append(n("p","仅在钱包已经提交付款、尚未显示到账，或需要重新核对余额及授权时使用。不要重复付款。"));
 const input=n("input"),label=n("label","原付款交易哈希 ");input.placeholder="0x…";input.autocomplete="off";label.append(input);advanced.append(label);
 const original=n("button","核验原付款"),refreshButton=n("button","刷新授权和余额");for(const b of [original,refreshButton]){b.type="button";advanced.append(b);}card.append(advanced);
 let busy=false,stage="loading",verified=false,last=null;
 const recorded=kind=>flow.recorded(kind,oid);
 try{input.value=order?.pay_hash||recorded("pay")||"";if(!H.test(input.value))input.value="";}catch{input.value="";}
 const present=(kind,text,label,disabled=false)=>{stage=kind;step.textContent=text;primary.textContent=label;primary.disabled=busy||disabled;original.disabled=busy||verified;refreshButton.disabled=busy||verified;};
 const render=()=>{
  if(!state())return;
  if(verified){present("verified","已核验到账，等待管理员审核及自动结算。","已提交审核",true);return;}
  if(!quote){if(order&&order.expiry>Math.floor(Date.now()/1000)+30&&!recorded("pay")){present("load","继续这笔充值订单，不会创建新订单。","继续原充值订单");}else{present("recover","报价已过期或原交易待核对；若已付款，请核验原交易。","核对原付款");}return;}
  if(!last){present("refresh","暂未核对钱包状态；请刷新，勿重复付款。","刷新订单状态");return;}
  const x=last,payRecord=recorded("pay"),approveRecord=recorded("approve");
  detail.textContent="应付 "+dec(x.required)+" USDT · 钱包余额 "+dec(x.balance)+" USDT";
  if(x.paid||payRecord||H.test(input.value)){present("recover","付款已提交或等待核验，请只核对原交易。","核对原付款");return;}
  if(!x.active){present("refresh","付款通道或订单暂不可用，请重新核对。","刷新订单状态");return;}
  if(BigInt(x.balance)<BigInt(x.required)){present("low","还差 "+dec((BigInt(x.required)-BigInt(x.balance)).toString())+" USDT，余额不足，不能授权或付款。","USDT 余额不足",true);return;}
  if(x.allowance===x.required){present("pay","第 2 步 · 在钱包确认本单付款。","确认支付 "+dec(x.required)+" USDT");return;}
  if(x.allowance==="0"&&!approveRecord){present("approve","第 1 步 · 仅授权本单金额，然后再确认付款。","授权 "+dec(x.required)+" USDT");return;}
  if(x.allowance==="0"&&approveRecord){present("refresh","授权已提交或状态待确认，请刷新核对，不要重复授权。","刷新授权状态");return;}
  present("refresh","钱包现有授权与本单金额不一致，请先核对钱包授权。","刷新授权状态");
 };
 const report=async()=>{
  if(!H.test(input.value)){advanced.open=true;input.focus();throw Error("请填写钱包的原付款交易哈希。");}
  const r=await call("verify",{order_id:oid,tx_hash:input.value.toLowerCase()});
  if(!state())return;
  if(r?.status==="payment_verified_waiting_admin"){verified=true;msg.textContent="已核验到账，等待管理员审核。无需再次付款。";advanced.open=false;}
  else{msg.textContent="尚未核验，请保留同一笔哈希。";}
 };
 const refresh=async()=>{if(!quote||!state())return;last=null;const x=await flow.paymentState(quote);if(state())last=x;};
 const run=async(fn)=>{if(busy||!state()||verified)return;busy=true;primary.disabled=original.disabled=refreshButton.disabled=true;try{await fn();}catch(e){if(state())msg.textContent=note(e);}finally{busy=false;if(state()){try{render()}catch(e){msg.textContent=note(e);primary.disabled=true;original.disabled=refreshButton.disabled=false;}}}};
 const setup=async()=>{window.SiduoGeneralWallet.validateQuote(quote,member);await refresh();};
 primary.onclick=()=>run(async()=>{
  const current=stage;msg.textContent="";
  if(current==="load"){quote=await call("issue",{request_id:order.request_id,offer_id:order.offer_id,whole_so:order.whole_so});if(!state())return;await setup();}
  else if(current==="approve"){await refresh();if(!state()||!last)return;render();if(stage!=="approve")return;const x=await flow.approve(quote);msg.textContent=x.status==="cancelled"?"已取消钱包操作。":"已提交授权，正在核对。";await refresh();}
  else if(current==="pay"){await refresh();if(!state()||!last)return;render();if(stage!=="pay")return;const x=await flow.pay(quote);if(x.hash){input.value=x.hash;await report()}else{msg.textContent="未确认新交易，请核对钱包原记录。";await refresh();}}
  else if(current==="recover"){if(H.test(input.value))await report();else{advanced.open=true;input.focus();msg.textContent="如已付款，请从钱包复制原交易哈希。";}}
  else if(current==="refresh"){await refresh();}
 });
 original.onclick=()=>run(report);refreshButton.onclick=()=>run(refresh);
 if(quote)run(setup);else try{render()}catch(e){msg.textContent=note(e);primary.disabled=true;}
}
function mountMember(host,{status,call,flow,alive,member}){
 if(!status||status.member!==member||status.protocol!=="numbered_invoice_general"||!Array.isArray(status.orders))return;
 const section=n("section");section.append(n("h3","我的充值订单"));host.append(section);
 for(const order of status.orders){if(!U.test(order.order_id)||!["quoted","review","sent"].includes(order.state))continue;paymentPanel(section,{call,flow,member,alive,order});}
}
function issue(host,{status,call,flow,alive,member,offer,whole,expectedRaw}){
 if(!status?.intakeAllowed||status.member!==member||!U.test(offer)||!Number.isInteger(whole)||whole<10||whole>1000)throw Error("充值尚未开放或金额无效。");
 const prefix="siduo-general-request:"+status.epoch+":"+member+":"+offer+":"+whole;
 if(!navigator.locks?.request)throw Error("无法安全保存订单，请在支持的钱包浏览器中操作。");
 return navigator.locks.request(prefix,{ifAvailable:true},async lock=>{
  if(!lock)throw Error("另一页面正在创建订单。");
  let request=localStorage.getItem(prefix);if(!request){request=crypto.randomUUID();localStorage.setItem(prefix,request);}
  if(!U.test(request))throw Error("原请求待核对，请勿重新创建。");
  const q=await call("issue",{request_id:request,offer_id:offer,whole_so:whole});
  const i=window.SiduoGeneralWallet.validateQuote(q,member);
  if(i.soRaw!==(BigInt(whole)*10n**18n).toString()||i.paymentRaw!==expectedRaw)throw Error("后台报价已经变化，请刷新核对。没有发起支付。");
  if(!alive())return;
  paymentPanel(host,{call,flow,alive,member,quote:q});
  // Only clear creation idempotency after the exact durable order is visible;
  // payment has its own immutable per-order lock.
  localStorage.removeItem(prefix);
 });
}
function mountAdmin(host,{status,call,flow,alive}){
 if(!status||!["configured","intake","settlement"].includes(status.phase)||!Array.isArray(status.pending))return;
 const card=n("article"),out=n("p");card.append(n("h3","普通充值 · 批量审核"),out);host.append(card);
 const fund=n("section"),fout=n("p"),amt=n("input"),dep=n("input"),auth=n("input");fund.className="so-general-funding";
 fund.append(n("h4","长期储备 · 补充及核验"),n("p","储备合约："+(status.vault||"尚未登记")),n("p","已核验累计备付 "+(status.funding?.authorizedFundingRaw?dec(status.funding.authorizedFundingRaw):"0")+" SO；最新链上可用储备 "+(status.capacity?.balanceRaw?dec(status.capacity.balanceRaw)+" SO（"+status.capacity.checkedAt+"）":"尚未刷新核验")),n("p","只接受指定资金钱包1397转入已登记的长期储备合约。核验实际到账后，由独立审核钱包确认本笔备付额度；这不是会员充值。"));
 amt.placeholder="补充 SO 数量（整数）";amt.inputMode="numeric";dep.placeholder="原 SO 转账哈希";auth.placeholder="原储备授权哈希";
 for(const [label,field] of [["SO 数量 ",amt],["原转账哈希 ",dep],["原审核哈希 ",auth]]){const l=n("label",label);l.append(field);fund.append(l);}
 const fields=()=>{const q=amt.value.trim();if(!/^[0-9]{2,5}$/.test(q)||BigInt(q)<10n||BigInt(q)>10000n||!H.test(dep.value.trim()))throw Error("请填写整数 SO 数量及对应的原交易哈希。");return {amount_raw:(BigInt(q)*10n**18n).toString(),tx_hash:dep.value.trim().toLowerCase()};};
 let authorization=null;
 async function confirmFunding(){const f=fields();if(!H.test(auth.value.trim()))throw Error("请填写原储备授权哈希。");const r=await call("funding_authorize_verify",{...f,authorization_tx:auth.value.trim().toLowerCase()});fout.textContent=r.status==="funding_verified"?"储备额度已双向核验登记。无需重复转账。":"尚未核验，请核对原哈希。";}
 button(fund,"核对原储备转账",async()=>{const f=fields();authorization=await call("funding_verify",f);if(authorization.status!=="wallet_funding_authorization_required")throw Error("本笔储备暂不可确认。");const prior=flow.recorded("funding",f.tx_hash);if(H.test(prior||""))auth.value=prior;fout.textContent="链上原转账已核验。请仅确认对应储备额度。";},fout);
 button(fund,"在钱包确认储备额度",async()=>{if(!authorization)throw Error("先核对原储备转账。");const f=fields();if(authorization.deposit_tx!==f.tx_hash||authorization.amount_raw!==f.amount_raw)throw Error("输入已变化，请重新核验。");const x=await flow.authorizeFunding(authorization);if(x.hash){auth.value=x.hash;await confirmFunding()}else fout.textContent="钱包尚未确认，请勿重复发起。";},fout);
 button(fund,"核验原储备授权凭证",confirmFunding,fout);fund.append(fout);if(status.phase==="configured"||status.phase==="settlement")button(fund,"核验长期储备与收款路由（无资金）",async()=>{const x=await call("activation_verify",{});fout.textContent=x.status==="activation_verified_no_payment"?"双节点激活及资金核验已通过，尚未自动开启会员付款。":"尚未通过激活核验。";},fout);card.append(fund);
 const selected=new Set(),existing=new Set();let prepared=null;
 for(const x of status.pending){if(!U.test(x.order_id)||!H.test(x.pay_hash||"")||x.state!=="review")continue;const row=n("p");row.append(n("strong","订单 "+x.order_id.slice(0,8)+" · "+x.member.slice(-4).toUpperCase()),n("span","　"+dec(x.pay_raw)+" USDT → "+dec(x.so_raw)+" SO"));
  if(x.batch_uuid){existing.add(x.batch_uuid);row.append(n("span","　已纳入审核批次"))}else {const l=n("label"," 纳入本次审核"),c=n("input");c.type="checkbox";c.onchange=()=>c.checked?selected.add(x.order_id):selected.delete(x.order_id);l.prepend(c);row.append(l)}card.append(row);}
 const details=n("div"),hash=n("input");hash.placeholder="原审核交易哈希";card.append(details,hash);
 async function show(r){if(!alive())return;if(r.status==="approved_waiting_automatic_settlement"){out.textContent="已确认审核，等待自动结算。不要重复审核。";return;}
  window.SiduoGeneralWallet.adminData(r);prepared=r;details.replaceChildren(n("p","审核批次 "+r.batch_uuid.slice(0,8)+" · "+r.jobs.length+" 笔 · 合计 "+dec(r.amount_raw)+" SO"));for(const j of r.jobs)details.append(n("p",j.recipient+" · "+dec(j.amount_raw)+" SO"));
  const prior=flow.recorded("review",r.batch_id);if(H.test(prior||""))hash.value=prior;
  button(details,"在钱包确认本批次审核",async()=>{const x=await flow.review(r);if(x.hash){hash.value=x.hash;await verify()}else out.textContent="没有重复提交，请核对原审核。";},out);
 }
 async function verify(){if(!prepared||!H.test(hash.value))throw Error("请先读取批次及原审核哈希。");const r=await call("review_verify",{batch:prepared.batch_uuid,tx_hash:hash.value.toLowerCase()});out.textContent=r.status==="approved_waiting_automatic_settlement"?"审核已核验，等待自动结算。":"尚未核验，请勿重签。";}
 if(status.phase!=="configured"){button(card,"核对所选订单并准备同一批次",async()=>{if(!selected.size)throw Error("请选择待审核订单。");await show(await call("review_prepare",{orders:[...selected]}));},out);
 for(const b of existing)button(card,"读取原批次 "+b.slice(0,8),async()=>show(await call("review_expected",{batch:b})),out);button(card,"核验原审核凭证",verify,out);}
}
window.SiduoGeneralPanels=Object.freeze({mountMember,mountAdmin,issue});
})();
